// Módulo de CuervoStream: gráficos e invitados incorporados.
#include <obs-module.h>
#include <obs-frontend-api.h>
#include <util/platform.h>
#include <util/util.hpp>

#include <browser-panel.hpp>

#include <QDockWidget>
#include <QMainWindow>
#include <QPointer>
#include <QTimer>

#include <atomic>
#include <thread>

#include <cstring>
#include <map>
#include <string>

#include "launcher.hpp"

OBS_DECLARE_MODULE()

#define PANEL_URL "http://localhost:8765/panel"
#define OVERLAY_URL "http://localhost:8765/overlay"
#define SOURCE_NAME "CuervoStream gráficos"
#define VIDEO_NAME "CuervoStream video"
#define VIDEO_URL "http://localhost:8765/video"

static QCef *cef = nullptr;
static QPointer<QCefWidget> panel;

MODULE_EXPORT const char *obs_module_description(void)
{
	return "Gráficos e invitados de CuervoStream";
}

#include "fixed.hpp"

static QPointer<FixedPanel> fixedPanel;

static void AddGraphics(void * = nullptr)
{
	GraphicsToTop();
}

/* ---------- cámara del conductor ----------
 * Los gráficos dejan en camara.json dónde va; acá se mueve la fuente y se guarda cómo estaba. */
static std::string DataFile(const char *name)
{
	BPtr<char> dir = obs_module_config_path("datos");
	return std::string(dir.Get()) + "/" + name;
}

static std::string callState; // "", "ok" o el motivo del error

/* Nombre que Windows le da al micrófono de una fuente de audio; vacío si es el predeterminado. */
static std::string MicDevice(obs_source_t *source)
{
	obs_data_t *settings = obs_source_get_settings(source);
	const std::string id = obs_data_get_string(settings, "device_id");
	obs_data_release(settings);
	std::string name;
	obs_properties_t *props = obs_source_properties(source);
	obs_property_t *list = props ? obs_properties_get(props, "device_id") : nullptr;
	for (size_t i = 0; list && id != "default" && i < obs_property_list_item_count(list); i++) {
		if (id == obs_property_list_item_string(list, i))
			name = obs_property_list_item_name(list, i);
	}
	obs_properties_destroy(props);
	return name;
}

static void ListDevices()
{
	static std::string last;
	struct Lists {
		obs_data_array_t *cameras, *mics;
	} lists = {obs_data_array_create(), obs_data_array_create()};
	obs_enum_sources(
		[](void *param, obs_source_t *source) {
			auto *l = static_cast<Lists *>(param);
			const char *id = obs_source_get_unversioned_id(source);
			const bool camera = strcmp(id, "dshow_input") == 0;
			if (camera || strcmp(id, "wasapi_input_capture") == 0) {
				obs_data_t *entry = obs_data_create();
				obs_data_set_string(entry, "name", obs_source_get_name(source));
				if (!camera)
					obs_data_set_string(entry, "device", MicDevice(source).c_str());
				obs_data_array_push_back(camera ? l->cameras : l->mics, entry);
				obs_data_release(entry);
			}
			return true;
		},
		&lists);
	obs_data_t *root = obs_data_create();
	obs_data_set_array(root, "camaras", lists.cameras);
	obs_data_set_array(root, "microfonos", lists.mics);
	obs_data_set_string(root, "llamada", callState.c_str());
	const std::string json = obs_data_get_json(root);
	if (json != last &&
	    os_quick_write_utf8_file(DataFile("camaras.json").c_str(), json.c_str(), json.size(), false))
		last = json;
	obs_data_release(root);
	obs_data_array_release(lists.cameras);
	obs_data_array_release(lists.mics);
}

/* ---------- el conductor en la videollamada ----------
 * OBS envía directo a la sala de VDO.Ninja (complemento obs-vdoninja) solo la cámara elegida y el
 * micrófono elegido. No usa la salida de la transmisión ni cámara virtual. */
static const int CALL_MIX = 5; // pista 6: solo el micrófono mientras dura la llamada

static obs_output_t *callOutput = nullptr;
static obs_service_t *callService = nullptr;
static obs_encoder_t *callVideo = nullptr;
static obs_encoder_t *callAudio = nullptr;
static obs_view_t *camView = nullptr;
static obs_scene_t *camScene = nullptr;
static std::string callKey, callMic;
static int callIdle = 0;
static std::map<std::string, uint32_t> mixers; // cómo estaban las pistas de cada fuente
static int oldMonitoring = -1;

static void OnlyMicOnCallTrack()
{
	obs_enum_sources(
		[](void *, obs_source_t *source) {
			if (!(obs_source_get_output_flags(source) & OBS_SOURCE_AUDIO))
				return true;
			const std::string name = obs_source_get_name(source);
			const uint32_t now = obs_source_get_audio_mixers(source);
			const uint32_t bit = 1u << CALL_MIX;
			const uint32_t want = name == callMic || name == VIDEO_NAME ? (now | bit) : (now & ~bit);
			if (want != now) {
				mixers.emplace(name, now);
				obs_source_set_audio_mixers(source, want);
			}
			return true;
		},
		nullptr);
}

// El conductor escucha por sus auriculares a los invitados que están al aire.
static void Listen(bool on)
{
	obs_source_t *graphics = obs_get_source_by_name(SOURCE_NAME);
	if (!graphics)
		return;
	if (on) {
		oldMonitoring = obs_source_get_monitoring_type(graphics);
		obs_source_set_monitoring_type(graphics, OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT);
	} else if (oldMonitoring >= 0) {
		obs_source_set_monitoring_type(graphics, obs_monitoring_type(oldMonitoring));
		oldMonitoring = -1;
	}
	obs_source_release(graphics);
}

static obs_sceneitem_t *callCamItem = nullptr, *callClipItem = nullptr;
static std::string callLayout;

static void StopCall()
{
	if (callOutput) {
		obs_output_stop(callOutput);
		obs_output_release(callOutput);
		callOutput = nullptr;
	}
	obs_service_release(callService);
	obs_encoder_release(callVideo);
	obs_encoder_release(callAudio);
	callService = nullptr;
	callVideo = callAudio = nullptr;
	if (camView) {
		obs_view_remove(camView);
		obs_view_set_source(camView, 0, nullptr);
		obs_view_destroy(camView);
		camView = nullptr;
	}
	obs_scene_release(camScene);
	camScene = nullptr;
	callCamItem = callClipItem = nullptr;
	callLayout.clear();
	for (const auto &entry : mixers) {
		obs_source_t *source = obs_get_source_by_name(entry.first.c_str());
		if (source)
			obs_source_set_audio_mixers(source, entry.second);
		obs_source_release(source);
	}
	mixers.clear();
	Listen(false);
	callKey.clear();
	callMic.clear();
	callState.clear();
}

static bool StartOutput(obs_data_t *settings, const char *videoEncoder, video_t *video)
{
	obs_data_t *v = obs_data_create();
	obs_data_set_string(v, "rate_control", "CBR");
	obs_data_set_int(v, "bitrate", 2500);
	obs_data_set_int(v, "keyint_sec", 2);
	obs_data_set_int(v, "bf", 0);
	obs_data_set_string(v, "profile", "baseline");
	if (strcmp(videoEncoder, "obs_x264") == 0) {
		obs_data_set_string(v, "preset", "veryfast");
		obs_data_set_string(v, "tune", "zerolatency");
	} else {
		obs_data_set_string(v, "tune", "ll");
	}
	callVideo = obs_video_encoder_create(videoEncoder, "cuervostream_call_video", v, nullptr);
	obs_data_release(v);

	obs_data_t *a = obs_data_create();
	obs_data_set_int(a, "bitrate", 64);
	callAudio = obs_audio_encoder_create("ffmpeg_opus", "cuervostream_call_audio", a, CALL_MIX, nullptr);
	obs_data_release(a);

	callService = obs_service_create_private("vdoninja_service", "cuervostream_call_service", settings);
	callOutput = obs_output_create("vdoninja_output", "cuervostream_call", settings, nullptr);
	if (!callVideo || !callAudio || !callService || !callOutput)
		return false;
	obs_encoder_set_video(callVideo, video);
	obs_encoder_set_audio(callAudio, obs_get_audio());
	obs_output_set_service(callOutput, callService);
	obs_output_set_video_encoder(callOutput, callVideo);
	obs_output_set_audio_encoder(callOutput, callAudio, 0);
	return obs_output_start(callOutput);
}

// Lo que ven los invitados: tu cámara sola o, con un video al aire, tu cámara y el video.
static void CallLayout()
{
	obs_video_info video;
	if (!callCamItem || !obs_get_video_info(&video))
		return;
	obs_data_t *camera = obs_data_create_from_json_file(DataFile("camara.json").c_str());
	const bool clip = camera && obs_data_get_bool(camera, "active") && obs_data_get_bool(camera, "video");
	const std::string key = clip ? obs_data_get_json(camera) : "solo";
	if (key != callLayout) {
		callLayout = key;
		const float kx = video.base_width / 1920.0f, ky = video.base_height / 1080.0f;
		vec2 pos, size;
		vec2_set(&pos, 0.0f, 0.0f);
		vec2_set(&size, float(video.base_width), float(video.base_height));
		if (clip) {
			vec2_set(&pos, float(obs_data_get_int(camera, "x")) * kx, float(obs_data_get_int(camera, "y")) * ky);
			vec2_set(&size, float(obs_data_get_int(camera, "w")) * kx,
				 float(obs_data_get_int(camera, "h")) * ky);
		}
		obs_sceneitem_set_pos(callCamItem, &pos);
		obs_sceneitem_set_bounds(callCamItem, &size);
		if (callClipItem)
			obs_sceneitem_set_visible(callClipItem, clip);
	}
	obs_data_release(camera);
}

static std::string StartCall(obs_data_t *want)
{
	obs_source_t *camera = obs_get_source_by_name(obs_data_get_string(want, "source"));
	obs_source_t *mic = obs_get_source_by_name(obs_data_get_string(want, "mic"));
	const bool haveMic = mic != nullptr;
	obs_source_release(mic);
	obs_video_info video;
	if (!camera || !haveMic || !obs_get_video_info(&video)) {
		const bool noCamera = !camera;
		obs_source_release(camera);
		return noCamera ? "No encontré la cámara en OBS." : "No encontré el micrófono en OBS.";
	}

	camScene = obs_scene_create_private("cuervostream_call");
	obs_sceneitem_t *item = obs_scene_add(camScene, camera);
	obs_source_release(camera);
	if (!item)
		return "No pude usar esa cámara.";
	vec2 size;
	vec2_set(&size, float(video.base_width), float(video.base_height));
	obs_sceneitem_set_bounds_type(item, OBS_BOUNDS_SCALE_OUTER);
	obs_sceneitem_set_bounds_crop(item, true);
	obs_sceneitem_set_bounds(item, &size);
	callCamItem = item;
	obs_source_t *clip = obs_get_source_by_name(VIDEO_NAME);
	if (clip) {
		callClipItem = obs_scene_add(camScene, clip);
		if (callClipItem) {
			obs_sceneitem_set_bounds_type(callClipItem, OBS_BOUNDS_SCALE_INNER);
			obs_sceneitem_set_bounds(callClipItem, &size);
		}
		obs_source_release(clip);
	}
	CallLayout();
	camView = obs_view_create();
	obs_view_set_source(camView, 0, obs_scene_get_source(camScene));
	video.output_width = 1280; // alcanza para un cuadro y pesa menos
	video.output_height = 720;
	video_t *output = obs_view_add2(camView, &video);
	if (!output)
		return "No pude preparar el video.";

	callMic = obs_data_get_string(want, "mic");
	OnlyMicOnCallTrack();
	Listen(true);

	obs_data_t *settings = obs_data_create();
	obs_data_set_string(settings, "stream_id", obs_data_get_string(want, "stream"));
	obs_data_set_string(settings, "room_id", obs_data_get_string(want, "room"));
	obs_data_set_string(settings, "password", obs_data_get_string(want, "password"));
	obs_data_set_int(settings, "bitrate", 2500);
	obs_data_set_int(settings, "max_viewers", 6);
	obs_data_set_int(settings, "audio_encoder_index", 0);
	bool ok = StartOutput(settings, "obs_nvenc_h264_tex", output); // placa NVIDIA
	if (!ok) {
		if (callOutput) {
			obs_output_release(callOutput);
			callOutput = nullptr;
		}
		obs_service_release(callService);
		obs_encoder_release(callVideo);
		obs_encoder_release(callAudio);
		ok = StartOutput(settings, "obs_x264", output); // sin placa compatible, por procesador
	}
	obs_data_release(settings);
	if (ok)
		return "ok";
	const char *error = callOutput ? obs_output_get_last_error(callOutput) : nullptr;
	return error && *error ? error : "No pude entrar a la sala.";
}

static void WatchCall()
{
	obs_data_t *want = obs_data_create_from_json_file(DataFile("llamada.json").c_str());
	const bool on = want && obs_data_get_bool(want, "on");
	const std::string key = on ? obs_data_get_json(want) : "";
	if (key != callKey) {
		StopCall();
		callKey = key;
		callIdle = 0;
		if (on)
			callState = StartCall(want);
	} else if (on && callOutput && callState == "ok") {
		OnlyMicOnCallTrack(); // por si se agregó una fuente con sonido
		CallLayout();
		callIdle = obs_output_active(callOutput) ? 0 : callIdle + 1;
		if (callIdle > 100) // unos 20 segundos sin conexión
			callState = "Se cortó la conexión con la sala. Salí y volvé a entrar.";
	}
	obs_data_release(want);
}

// Instagram no arranca solo: el botón "Play" del panel llega acá como un clic sobre el video.
/* ---------- silencio de micrófonos mientras está la pantalla de previa o pausa ----------
 * Se anotan en un archivo los que se silenciaron: así vuelven aunque CuervoStream se cierre antes. */
static void WatchMute()
{
	static bool muted = false;
	obs_data_t *want = obs_data_create_from_json_file(DataFile("silencio.json").c_str());
	const bool on = want && obs_data_get_bool(want, "on");
	obs_data_release(want);
	const std::string store = DataFile("silencio_previo.json");

	if (on && !muted) {
		muted = true;
		obs_data_array_t *names = obs_data_array_create();
		obs_data_t *old = obs_data_create_from_json_file(store.c_str());
		if (old) {
			obs_data_array_release(names);
			names = obs_data_get_array(old, "mics");
			obs_data_release(old);
		}
		obs_enum_sources(
			[](void *data, obs_source_t *source) {
				const std::string id = obs_source_get_unversioned_id(source);
				const bool mic = id == "wasapi_input_capture" ||
						 (id == "dshow_input" &&
						  (obs_source_get_output_flags(source) & OBS_SOURCE_AUDIO));
				if (!mic || obs_source_muted(source))
					return true;
				obs_source_set_muted(source, true);
				obs_data_t *entry = obs_data_create();
				obs_data_set_string(entry, "name", obs_source_get_name(source));
				obs_data_array_push_back(static_cast<obs_data_array_t *>(data), entry);
				obs_data_release(entry);
				return true;
			},
			names);
		obs_data_t *save = obs_data_create();
		obs_data_set_array(save, "mics", names);
		obs_data_save_json(save, store.c_str());
		obs_data_release(save);
		obs_data_array_release(names);
		return;
	}
	if (on)
		return;
	muted = false;
	obs_data_t *old = obs_data_create_from_json_file(store.c_str());
	if (!old)
		return;
	obs_data_array_t *names = obs_data_get_array(old, "mics");
	bool missing = false;
	for (size_t i = 0; i < obs_data_array_count(names); i++) {
		obs_data_t *entry = obs_data_array_item(names, i);
		obs_source_t *source = obs_get_source_by_name(obs_data_get_string(entry, "name"));
		if (source)
			obs_source_set_muted(source, false);
		else
			missing = true; // todavía no cargó la escena: se reintenta
		obs_source_release(source);
		obs_data_release(entry);
	}
	obs_data_array_release(names);
	obs_data_release(old);
	static int tries = 0;
	if (!missing || ++tries > 100) {
		tries = 0;
		os_unlink(store.c_str());
	}
}

/* ---------- semáforo del micrófono para el celular ----------
 * Un solo medidor, y el archivo se escribe solo cuando cambia el color. */
static obs_volmeter_t *meter = nullptr;
static std::string meterName;
static std::atomic<uint64_t> heardAt{0};

static void OnLevel(void *, const float[MAX_AUDIO_CHANNELS], const float peak[MAX_AUDIO_CHANNELS],
		    const float[MAX_AUDIO_CHANNELS])
{
	if (peak[0] > -45.0f)
		heardAt = os_gettime_ns();
}

static void StopMeter()
{
	if (meter)
		obs_volmeter_destroy(meter);
	meter = nullptr;
	meterName.clear();
}

static void WatchMic()
{
	static int ticks = 0;
	static std::string last;
	if (ticks++ % 5) // una vez por segundo
		return;

	std::string name = callMic;
	if (name.empty())
		obs_enum_sources(
			[](void *data, obs_source_t *source) {
				if (strcmp(obs_source_get_unversioned_id(source), "wasapi_input_capture") != 0)
					return true;
				*static_cast<std::string *>(data) = obs_source_get_name(source);
				return false;
			},
			&name);

	obs_source_t *mic = name.empty() ? nullptr : obs_get_source_by_name(name.c_str());
	const char *state = "sin";
	if (mic) {
		if (name != meterName) {
			StopMeter();
			meter = obs_volmeter_create(OBS_FADER_LOG);
			obs_volmeter_add_callback(meter, OnLevel, nullptr);
			obs_volmeter_attach_source(meter, mic);
			meterName = name;
			heardAt = os_gettime_ns();
		}
		if (obs_source_muted(mic))
			state = "mudo";
		else
			state = os_gettime_ns() - heardAt < 12000000000ULL ? "ok" : "silencio";
	} else {
		StopMeter();
	}
	obs_source_release(mic);

	if (last == state)
		return;
	const std::string json = std::string("{\"state\":\"") + state + "\"}";
	if (os_quick_write_utf8_file(DataFile("micro.json").c_str(), json.c_str(), json.size(), false))
		last = state;
}

static void WatchClick()
{
	static long long last = -1;
	obs_data_t *want = obs_data_create_from_json_file(DataFile("clic.json").c_str());
	const long long n = want ? obs_data_get_int(want, "n") : 0;
	if (last >= 0 && n && n != last) {
		obs_source_t *clip = obs_get_source_by_name(VIDEO_NAME);
		if (clip) {
			obs_mouse_event event = {0, int32_t(obs_data_get_int(want, "x")),
						 int32_t(obs_data_get_int(want, "y"))};
			obs_source_send_mouse_move(clip, &event, false);
			obs_source_send_mouse_click(clip, &event, MOUSE_LEFT, false, 1);
			obs_source_send_mouse_click(clip, &event, MOUSE_LEFT, true, 1);
			obs_source_release(clip);
		}
	}
	if (n || last < 0)
		last = n;
	obs_data_release(want);
}

static obs_sceneitem_t *FindItem(const char *scene, const char *source)
{
	obs_source_t *s = obs_get_source_by_name(scene);
	if (!s)
		return nullptr;
	obs_scene_t *sc = obs_scene_from_source(s);
	obs_sceneitem_t *item = sc ? obs_scene_find_source(sc, source) : nullptr;
	obs_source_release(s);
	return item;
}

static void SaveOriginal(obs_sceneitem_t *item, const char *scene, const char *source)
{
	obs_transform_info t;
	obs_sceneitem_crop crop;
	obs_sceneitem_get_info2(item, &t);
	obs_sceneitem_get_crop(item, &crop);
	obs_data_t *d = obs_data_create();
	obs_data_set_string(d, "scene", scene);
	obs_data_set_string(d, "source", source);
	obs_data_set_vec2(d, "pos", &t.pos);
	obs_data_set_double(d, "rot", t.rot);
	obs_data_set_vec2(d, "scale", &t.scale);
	obs_data_set_int(d, "alignment", t.alignment);
	obs_data_set_int(d, "bounds_type", t.bounds_type);
	obs_data_set_int(d, "bounds_alignment", t.bounds_alignment);
	obs_data_set_vec2(d, "bounds", &t.bounds);
	obs_data_set_bool(d, "crop_to_bounds", t.crop_to_bounds);
	obs_data_set_int(d, "left", crop.left);
	obs_data_set_int(d, "top", crop.top);
	obs_data_set_int(d, "right", crop.right);
	obs_data_set_int(d, "bottom", crop.bottom);
	obs_data_save_json(d, DataFile("camara_original.json").c_str());
	obs_data_release(d);
}

static void Restore(obs_data_t *d)
{
	obs_sceneitem_t *item = FindItem(obs_data_get_string(d, "scene"), obs_data_get_string(d, "source"));
	if (item) {
		obs_transform_info t = {};
		obs_sceneitem_crop crop = {};
		obs_data_get_vec2(d, "pos", &t.pos);
		t.rot = float(obs_data_get_double(d, "rot"));
		obs_data_get_vec2(d, "scale", &t.scale);
		t.alignment = uint32_t(obs_data_get_int(d, "alignment"));
		t.bounds_type = obs_bounds_type(obs_data_get_int(d, "bounds_type"));
		t.bounds_alignment = uint32_t(obs_data_get_int(d, "bounds_alignment"));
		obs_data_get_vec2(d, "bounds", &t.bounds);
		t.crop_to_bounds = obs_data_get_bool(d, "crop_to_bounds");
		crop.left = int(obs_data_get_int(d, "left"));
		crop.top = int(obs_data_get_int(d, "top"));
		crop.right = int(obs_data_get_int(d, "right"));
		crop.bottom = int(obs_data_get_int(d, "bottom"));
		obs_sceneitem_set_info2(item, &t);
		obs_sceneitem_set_crop(item, &crop);
	}
	os_unlink(DataFile("camara_original.json").c_str());
}

// La capa de gráficos tiene que quedar arriba de la cámara para que se vean los marcos.
static void GraphicsAbove(obs_scene_t *scene, obs_sceneitem_t *camera)
{
	obs_sceneitem_t *graphics = obs_scene_find_source(scene, SOURCE_NAME);
	if (!graphics)
		return;
	struct Order {
		obs_sceneitem_t *graphics, *camera;
		bool passed, above;
	} order = {graphics, camera, false, false};
	obs_scene_enum_items(
		scene,
		[](obs_scene_t *, obs_sceneitem_t *item, void *param) {
			auto *o = static_cast<Order *>(param); // de abajo hacia arriba
			if (item == o->graphics)
				o->passed = true;
			else if (item == o->camera && o->passed)
				o->above = true;
			return true;
		},
		&order);
	if (order.above)
		obs_sceneitem_set_order(graphics, OBS_ORDER_MOVE_TOP);
}

/* La cámara se desliza hasta su lugar, al mismo ritmo que los cuadros y el video (600 ms). */
struct Box {
	float x, y, w, h;
};
static struct {
	bool on = false, restore = false;
	std::string scene, source;
	Box from = {}, to = {};
	uint64_t start = 0;
} slide;

static Box BoxOf(obs_sceneitem_t *item)
{
	obs_transform_info t;
	obs_sceneitem_crop crop;
	obs_sceneitem_get_info2(item, &t);
	obs_sceneitem_get_crop(item, &crop);
	obs_source_t *s = obs_sceneitem_get_source(item);
	Box b = {t.pos.x, t.pos.y, t.bounds.x, t.bounds.y};
	if (t.bounds_type == OBS_BOUNDS_NONE) {
		b.w = (float(obs_source_get_width(s)) - crop.left - crop.right) * t.scale.x;
		b.h = (float(obs_source_get_height(s)) - crop.top - crop.bottom) * t.scale.y;
	}
	if (!(t.alignment & OBS_ALIGN_LEFT))
		b.x -= (t.alignment & OBS_ALIGN_RIGHT) ? b.w : b.w / 2;
	if (!(t.alignment & OBS_ALIGN_TOP))
		b.y -= (t.alignment & OBS_ALIGN_BOTTOM) ? b.h : b.h / 2;
	return b;
}

static Box SavedBox(obs_data_t *d, obs_sceneitem_t *item)
{
	vec2 pos, scale, bounds;
	obs_data_get_vec2(d, "pos", &pos);
	obs_data_get_vec2(d, "scale", &scale);
	obs_data_get_vec2(d, "bounds", &bounds);
	const uint32_t align = uint32_t(obs_data_get_int(d, "alignment"));
	obs_source_t *s = obs_sceneitem_get_source(item);
	Box b = {pos.x, pos.y, bounds.x, bounds.y};
	if (obs_data_get_int(d, "bounds_type") == OBS_BOUNDS_NONE) {
		b.w = float(obs_source_get_width(s) - obs_data_get_int(d, "left") - obs_data_get_int(d, "right")) * scale.x;
		b.h = float(obs_source_get_height(s) - obs_data_get_int(d, "top") - obs_data_get_int(d, "bottom")) * scale.y;
	}
	if (!(align & OBS_ALIGN_LEFT))
		b.x -= (align & OBS_ALIGN_RIGHT) ? b.w : b.w / 2;
	if (!(align & OBS_ALIGN_TOP))
		b.y -= (align & OBS_ALIGN_BOTTOM) ? b.h : b.h / 2;
	return b;
}

static void Place(obs_sceneitem_t *item, const Box &b)
{
	obs_transform_info t = {};
	vec2_set(&t.pos, b.x, b.y);
	vec2_set(&t.scale, 1.0f, 1.0f);
	vec2_set(&t.bounds, b.w, b.h);
	t.alignment = OBS_ALIGN_LEFT | OBS_ALIGN_TOP;
	t.bounds_type = OBS_BOUNDS_SCALE_OUTER; // llena el cuadro sin deformar
	t.bounds_alignment = OBS_ALIGN_CENTER;  // centrada
	t.crop_to_bounds = true;
	obs_sceneitem_crop crop = {};
	obs_sceneitem_set_crop(item, &crop);
	obs_sceneitem_set_info2(item, &t);
}

static void StepSlide()
{
	if (!slide.on)
		return;
	float t = float(os_gettime_ns() - slide.start) / 600000000.0f;
	t = t > 1.0f ? 1.0f : t;
	const float u = -2.0f * t + 2.0f;
	const float e = t < 0.5f ? 4.0f * t * t * t : 1.0f - u * u * u / 2.0f; // arranca y frena suave
	obs_sceneitem_t *item = FindItem(slide.scene.c_str(), slide.source.c_str());
	if (item) {
		const Box &a = slide.from, &z = slide.to;
		Place(item, {a.x + (z.x - a.x) * e, a.y + (z.y - a.y) * e, a.w + (z.w - a.w) * e,
			     a.h + (z.h - a.h) * e});
	}
	if (t < 1.0f && item)
		return;
	slide.on = false;
	if (slide.restore) { // llegó: se repone exactamente como estaba
		obs_data_t *saved = obs_data_create_from_json_file(DataFile("camara_original.json").c_str());
		if (saved)
			Restore(saved);
		obs_data_release(saved);
	}
}

static void StartSlide(obs_sceneitem_t *item, const std::string &scene, const std::string &source, Box to,
		       bool restore, bool instant)
{
	slide = {true, restore, scene, source, BoxOf(item), to, os_gettime_ns()};
	if (instant)
		slide.start -= 600000000ULL;
	StepSlide();
}

static void MoveCamera()
{
	static std::string last;
	obs_source_t *current = obs_frontend_get_current_scene();
	if (!current)
		return;
	const std::string scene = obs_source_get_name(current);
	obs_data_t *want = obs_data_create_from_json_file(DataFile("camara.json").c_str());
	const std::string source = want ? obs_data_get_string(want, "source") : "";
	const bool shown = LayerShown(scene.c_str(), TOP);
	const bool active = want && obs_data_get_bool(want, "active") && !source.empty() && shown;
	const std::string key = scene + (shown ? "\n" : " oculta\n") + (want ? obs_data_get_json(want) : "");

	if (key != last) {
		const bool first = last.empty(); // al abrir el programa se acomoda sin animación
		obs_data_t *saved = obs_data_create_from_json_file(DataFile("camara_original.json").c_str());
		// Otra escena, otra cámara o capa oculta: se repone de una.
		if (saved && (!shown || scene != obs_data_get_string(saved, "scene") ||
			      (active && source != obs_data_get_string(saved, "source")))) {
			slide.on = false;
			Restore(saved);
			obs_data_release(saved);
			saved = nullptr;
		}

		obs_sceneitem_t *item = active ? FindItem(scene.c_str(), source.c_str()) : nullptr;
		obs_video_info video;
		if (item && obs_get_video_info(&video)) {
			if (!saved)
				SaveOriginal(item, scene.c_str(), source.c_str());
			const float kx = video.base_width / 1920.0f, ky = video.base_height / 1080.0f;
			const Box to = {float(obs_data_get_int(want, "x")) * kx, float(obs_data_get_int(want, "y")) * ky,
					float(obs_data_get_int(want, "w")) * kx, float(obs_data_get_int(want, "h")) * ky};
			GraphicsAbove(obs_scene_from_source(current), item);
			StartSlide(item, scene, source, to, false, first);
		} else if (!active && saved) { // vuelve a su lugar deslizándose
			const char *name = obs_data_get_string(saved, "source");
			obs_sceneitem_t *back = FindItem(scene.c_str(), name);
			if (back)
				StartSlide(back, scene, name, SavedBox(saved, back), true, first);
			else
				Restore(saved);
		}
		if (!active || item)
			last = key; // si la cámara no está en esta escena, se vuelve a intentar
		obs_data_release(saved);
	}
	StepSlide();

	obs_data_release(want);
	obs_source_release(current);
}

static QPointer<QTimer> watcher;

/* El programa de los gráficos puede tardar (el antivirus lo revisa antes de dejarlo abrir): se lanza
 * aparte para no frenar la apertura, y al responder se vuelven a cargar el panel y las fuentes. */
static std::thread launcher;
static std::atomic<bool> closing{false}, graphicsReady{false};

static void Reload()
{
	if (panel)
		panel->reloadPage();
	for (const char *name : {SOURCE_NAME, VIDEO_NAME}) {
		obs_source_t *source = obs_get_source_by_name(name);
		if (!source)
			continue;
		obs_properties_t *props = obs_source_properties(source);
		obs_property_t *button = props ? obs_properties_get(props, "refreshnocache") : nullptr;
		if (button)
			obs_property_button_clicked(button, source);
		obs_properties_destroy(props);
		obs_source_release(source);
	}
}

static void WatchCamera()
{
	QTimer *timer = new QTimer(static_cast<QMainWindow *>(obs_frontend_get_main_window()));
	watcher = timer;
	QObject::connect(timer, &QTimer::timeout, [ticks = 0]() mutable {
		if (ticks % 3 == 0) {
			SyncFixed();
			if (fixedPanel)
				fixedPanel->Refresh();
		}
		static bool loaded = false;
		if (!loaded && graphicsReady) {
			loaded = true;
			Reload();
		}
		WatchCall();
		WatchClick();
		WatchMute();
		WatchMic();
		if (ticks++ % 10 == 0)
			ListDevices();
	});
	timer->start(200);
	// La cámara va aparte, al ritmo de la imagen, para que el movimiento sea fluido.
	QTimer *mover = new QTimer(timer);
	QObject::connect(mover, &QTimer::timeout, MoveCamera);
	mover->start(33);
}

static void AddPanel(bool firstRun)
{
	cef = obs_browser_init_panel();
	if (!cef) {
		blog(LOG_WARNING, "[cuervostream] no hay navegador incorporado");
		return;
	}
	if (!cef->initialized()) {
		cef->init_browser();
		cef->wait_for_browser_init();
	}

	auto *window = static_cast<QMainWindow *>(obs_frontend_get_main_window());
	panel = cef->create_widget(nullptr, PANEL_URL);
	panel->setMinimumSize(380, 320);
	if (!obs_frontend_add_dock_by_id("cuervostream_graficos", "Gráficos e invitados", panel.data()))
		return;

	// OBS repone la ventana antes de que existan estos paneles: se les pide que vuelvan a como estaban.
	auto *dock = qobject_cast<QDockWidget *>(panel->parentWidget());
	if (dock && !window->restoreDockWidget(dock) && firstRun) {
		window->addDockWidget(Qt::RightDockWidgetArea, dock);
		dock->setFloating(false);
		dock->setVisible(true);
		window->resizeDocks({dock}, {420}, Qt::Horizontal);
	}
}

static void AddFixedPanel()
{
	fixedPanel = new FixedPanel;
	fixedPanel->setMinimumSize(300, 420);
	if (!obs_frontend_add_dock_by_id("cuervostream_fijas", "Fuentes fijas", fixedPanel.data()))
		return;
	auto *window = static_cast<QMainWindow *>(obs_frontend_get_main_window());
	auto *dock = qobject_cast<QDockWidget *>(fixedPanel->parentWidget());
	if (dock && !window->restoreDockWidget(dock)) { // primera vez
		window->addDockWidget(Qt::LeftDockWidgetArea, dock);
		dock->setFloating(false);
		dock->setVisible(true);
	}
}

static void OnEvent(enum obs_frontend_event event, void *)
{
	if (event == OBS_FRONTEND_EVENT_FINISHED_LOADING) {
		BPtr<char> dir = obs_module_config_path("");
		BPtr<char> marker = obs_module_config_path("primer_arranque");
		os_mkdirs(dir);
		bool firstRun = !os_file_exists(marker);
		AddPanel(firstRun);
		AddFixedPanel();
		fixedReady = true;
		WatchCamera();
		if (firstRun) {
			os_quick_write_utf8_file(marker, "1", 1, false);
		}
	} else if (event == OBS_FRONTEND_EVENT_SCENE_COLLECTION_CHANGED) {
		fixedReady = true;
	} else if (event == OBS_FRONTEND_EVENT_SCENE_COLLECTION_CHANGING) {
		fixedReady = false;
	} else if (event == OBS_FRONTEND_EVENT_SCENE_COLLECTION_CLEANUP) {
		fixedReady = false;
		StopMeter();
		StopCall(); // suelta las fuentes antes de que OBS las cierre
	} else if (event == OBS_FRONTEND_EVENT_EXIT) {
		fixedReady = false;
		if (watcher)
			watcher->stop();
		StopMeter();
		StopCall();
		if (panel)
			panel->closeBrowser();
	}
}

bool obs_module_load(void)
{
	BPtr<char> exe = obs_module_file("envivo.exe");
	BPtr<char> data = obs_module_config_path("datos");
	if (!exe) {
		blog(LOG_ERROR, "[cuervostream] falta envivo.exe");
		return false;
	}
	os_mkdirs(data);
	launcher = std::thread([path = std::string(exe.Get()), dir = std::string(data.Get())]() {
		bool up = StartGraphics(path, dir);
		for (int i = 0; !up && !closing && i < 600; i++) {
			os_sleep_ms(500);
			up = GraphicsUp();
		}
		if (up)
			graphicsReady = true;
		else
			blog(LOG_WARNING, "[cuervostream] los gráficos no respondieron");
	});

	obs_frontend_add_event_callback(OnEvent, nullptr);
	obs_frontend_add_tools_menu_item("Poner los gráficos en las fuentes fijas", AddGraphics, nullptr);
	return true;
}

void obs_module_unload(void)
{
	closing = true;
	if (launcher.joinable())
		launcher.join();
	StopGraphics();
}
