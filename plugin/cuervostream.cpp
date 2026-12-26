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

static void ListCameras()
{
	static std::string last;
	obs_data_array_t *list = obs_data_array_create();
	obs_enum_sources(
		[](void *param, obs_source_t *source) {
			if (strcmp(obs_source_get_unversioned_id(source), "dshow_input") == 0) {
				obs_data_t *entry = obs_data_create();
				obs_data_set_string(entry, "name", obs_source_get_name(source));
				obs_data_array_push_back(static_cast<obs_data_array_t *>(param), entry);
				obs_data_release(entry);
			}
			return true;
		},
		list);
	obs_data_t *root = obs_data_create();
	obs_data_set_array(root, "camaras", list);
	const std::string json = obs_data_get_json(root);
	if (json != last &&
	    os_quick_write_utf8_file(DataFile("camaras.json").c_str(), json.c_str(), json.size(), false))
		last = json;
	obs_data_release(root);
	obs_data_array_release(list);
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

static void WatchCamera()
{
	auto *timer = new QTimer(static_cast<QMainWindow *>(obs_frontend_get_main_window()));
	QObject::connect(timer, &QTimer::timeout, [ticks = 0]() mutable {
		if (ticks++ % 10 == 0)
			ListCameras();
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
	} else if (event == OBS_FRONTEND_EVENT_EXIT && panel) {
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
