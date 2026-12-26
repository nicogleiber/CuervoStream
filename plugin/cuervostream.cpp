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

#include <cstring>
#include <string>

#include "launcher.hpp"

OBS_DECLARE_MODULE()

#define PANEL_URL "http://localhost:8765/panel"
#define OVERLAY_URL "http://localhost:8765/overlay"
#define SOURCE_NAME "CuervoStream gráficos"

static QCef *cef = nullptr;
static QPointer<QCefWidget> panel;

MODULE_EXPORT const char *obs_module_description(void)
{
	return "Gráficos e invitados de CuervoStream";
}

// Pone la capa de gráficos arriba de todo en la escena actual, del tamaño del lienzo.
static void AddGraphics(void * = nullptr)
{
	obs_source_t *current = obs_frontend_get_current_scene();
	if (!current)
		return;
	obs_scene_t *scene = obs_scene_from_source(current);

	obs_source_t *source = obs_get_source_by_name(SOURCE_NAME);
	if (!source) {
		obs_data_t *settings = obs_data_create();
		obs_data_set_string(settings, "url", OVERLAY_URL);
		obs_data_set_int(settings, "width", 1920);
		obs_data_set_int(settings, "height", 1080);
		obs_data_set_bool(settings, "reroute_audio", true);
		source = obs_source_create("browser_source", SOURCE_NAME, settings, nullptr);
		obs_data_release(settings);
	}

	if (source && scene && !obs_scene_find_source(scene, SOURCE_NAME)) {
		obs_sceneitem_t *item = obs_scene_add(scene, source);
		obs_video_info video;
		if (item && obs_get_video_info(&video)) {
			vec2 size;
			vec2_set(&size, float(video.base_width), float(video.base_height));
			obs_sceneitem_set_bounds_type(item, OBS_BOUNDS_SCALE_INNER);
			obs_sceneitem_set_bounds(item, &size);
			obs_sceneitem_set_order(item, OBS_ORDER_MOVE_TOP);
		}
	}

	obs_source_release(source);
	obs_source_release(current);
}

/* ---------- cámara del conductor ----------
 * Los gráficos dejan en camara.json dónde va; acá se mueve la fuente y se guarda cómo estaba. */
static std::string DataFile(const char *name)
{
	BPtr<char> dir = obs_module_config_path("datos");
	return std::string(dir.Get()) + "/" + name;
}

static std::string vcamState;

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
	obs_data_set_string(root, "vcam", vcamState.c_str());
	const std::string json = obs_data_get_json(root);
	if (json != last &&
	    os_quick_write_utf8_file(DataFile("camaras.json").c_str(), json.c_str(), json.size(), false))
		last = json;
	obs_data_release(root);
	obs_data_array_release(lists.cameras);
	obs_data_array_release(lists.mics);
}

/* ---------- cámara virtual para la videollamada ----------
 * "program" usa la cámara virtual de siempre; "camera" manda solo la cámara, sin gráficos ni invitados. */
static obs_output_t *ownCam = nullptr;
static obs_view_t *camView = nullptr;
static obs_scene_t *camScene = nullptr;
static bool startedProgram = false;
static std::string vcamKey;

static void StopVcam()
{
	if (ownCam) {
		obs_output_stop(ownCam);
		obs_output_release(ownCam);
		ownCam = nullptr;
	}
	if (camView) {
		obs_view_remove(camView);
		obs_view_set_source(camView, 0, nullptr);
		obs_view_destroy(camView);
		camView = nullptr;
	}
	if (camScene) {
		obs_scene_release(camScene);
		camScene = nullptr;
	}
	if (startedProgram) {
		obs_frontend_stop_virtualcam();
		startedProgram = false;
	}
	vcamKey.clear();
	vcamState.clear();
}

static bool StartCameraOnly(const char *name)
{
	obs_source_t *source = obs_get_source_by_name(name);
	obs_video_info video;
	if (!source || !obs_get_video_info(&video)) {
		obs_source_release(source);
		return false;
	}
	camScene = obs_scene_create_private("cuervostream_vcam");
	obs_sceneitem_t *item = obs_scene_add(camScene, source);
	obs_source_release(source);
	if (!item)
		return false;
	vec2 size;
	vec2_set(&size, float(video.base_width), float(video.base_height));
	obs_sceneitem_set_bounds_type(item, OBS_BOUNDS_SCALE_OUTER);
	obs_sceneitem_set_bounds_crop(item, true);
	obs_sceneitem_set_bounds(item, &size);

	camView = obs_view_create();
	obs_view_set_source(camView, 0, obs_scene_get_source(camScene));
	video_t *output = obs_view_add(camView);
	ownCam = obs_output_create("virtualcam_output", "cuervostream_vcam", nullptr, nullptr);
	if (!output || !ownCam)
		return false;
	obs_output_set_media(ownCam, output, obs_get_audio());
	return obs_output_start(ownCam);
}

static void WatchVcam()
{
	obs_data_t *want = obs_data_create_from_json_file(DataFile("vcam.json").c_str());
	const std::string mode = want ? obs_data_get_string(want, "mode") : "";
	const std::string source = want ? obs_data_get_string(want, "source") : "";
	const std::string key = mode.empty() ? "" : mode + "\n" + source;
	obs_data_release(want);
	if (key == vcamKey)
		return;
	StopVcam();
	vcamKey = key;
	if (mode.empty())
		return;
	bool ok = obs_frontend_virtualcam_active();
	if (!ok && mode == "camera") {
		ok = StartCameraOnly(source.c_str());
	} else if (!ok) {
		obs_frontend_start_virtualcam();
		ok = startedProgram = obs_frontend_virtualcam_active();
	}
	vcamState = ok ? "ok" : "error";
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

static void MoveCamera()
{
	static std::string last;
	obs_source_t *current = obs_frontend_get_current_scene();
	if (!current)
		return;
	const std::string scene = obs_source_get_name(current);
	obs_data_t *want = obs_data_create_from_json_file(DataFile("camara.json").c_str());
	const std::string source = want ? obs_data_get_string(want, "source") : "";
	const bool active = want && obs_data_get_bool(want, "active") && !source.empty();
	const std::string key = scene + "\n" + (want ? obs_data_get_json(want) : "");

	if (key != last) {
		obs_data_t *saved = obs_data_create_from_json_file(DataFile("camara_original.json").c_str());
		if (saved && (!active || scene != obs_data_get_string(saved, "scene") ||
			      source != obs_data_get_string(saved, "source"))) {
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
			obs_transform_info t = {};
			vec2_set(&t.pos, float(obs_data_get_int(want, "x")) * kx, float(obs_data_get_int(want, "y")) * ky);
			vec2_set(&t.scale, 1.0f, 1.0f);
			vec2_set(&t.bounds, float(obs_data_get_int(want, "w")) * kx,
				 float(obs_data_get_int(want, "h")) * ky);
			t.alignment = OBS_ALIGN_LEFT | OBS_ALIGN_TOP;
			t.bounds_type = OBS_BOUNDS_SCALE_OUTER; // llena el cuadro sin deformar
			t.bounds_alignment = OBS_ALIGN_CENTER;  // centrada
			t.crop_to_bounds = true;
			obs_sceneitem_crop crop = {};
			obs_sceneitem_set_crop(item, &crop);
			obs_sceneitem_set_info2(item, &t);
			GraphicsAbove(obs_scene_from_source(current), item);
		}
		if (!active || item)
			last = key; // si la cámara no está en esta escena, se vuelve a intentar
		obs_data_release(saved);
	}

	obs_data_release(want);
	obs_source_release(current);
}

static QPointer<QTimer> watcher;

static void WatchCamera()
{
	QTimer *timer = new QTimer(static_cast<QMainWindow *>(obs_frontend_get_main_window()));
	watcher = timer;
	QObject::connect(timer, &QTimer::timeout, [ticks = 0]() mutable {
		WatchVcam();
		if (ticks++ % 10 == 0)
			ListDevices();
		MoveCamera();
	});
	timer->start(200);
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

	auto *dock = qobject_cast<QDockWidget *>(panel->parentWidget());
	if (dock && firstRun) {
		window->addDockWidget(Qt::RightDockWidgetArea, dock);
		dock->setFloating(false);
		dock->setVisible(true);
		window->resizeDocks({dock}, {420}, Qt::Horizontal);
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
		WatchCamera();
		if (firstRun) {
			AddGraphics();
			os_quick_write_utf8_file(marker, "1", 1, false);
		}
	} else if (event == OBS_FRONTEND_EVENT_SCENE_COLLECTION_CLEANUP) {
		StopVcam(); // suelta las fuentes antes de que OBS las cierre
	} else if (event == OBS_FRONTEND_EVENT_EXIT) {
		if (watcher)
			watcher->stop();
		StopVcam();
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
	if (!StartGraphics(exe.Get(), data.Get()))
		blog(LOG_WARNING, "[cuervostream] los gráficos no respondieron");

	obs_frontend_add_event_callback(OnEvent, nullptr);
	obs_frontend_add_tools_menu_item("Agregar gráficos a esta escena", AddGraphics, nullptr);
	return true;
}

void obs_module_unload(void)
{
	StopGraphics();
}
