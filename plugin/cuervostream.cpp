// Módulo de CuervoStream: gráficos e invitados incorporados.
#include <obs-module.h>
#include <obs-frontend-api.h>
#include <util/platform.h>
#include <util/util.hpp>

#include <browser-panel.hpp>

#include <QDockWidget>
#include <QMainWindow>
#include <QPointer>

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
