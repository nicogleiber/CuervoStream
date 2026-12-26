// Fuentes fijas: dos escenas propias ("encima" y "fondo") que aparecen dentro de todas las demás,
// así una fuente se configura una sola vez. Se puede ocultar cada capa en cada escena.
// Se incluye una sola vez desde cuervostream.cpp (usa SOURCE_NAME y OVERLAY_URL).
#pragma once

#include <QCheckBox>
#include <QHBoxLayout>
#include <QHeaderView>
#include <QLabel>
#include <QListWidget>
#include <QMenu>
#include <QMessageBox>
#include <QPushButton>
#include <QScrollArea>
#include <QTreeWidget>
#include <QVBoxLayout>

#include <vector>

#define FIXED_MARK "cuervostream_fixed"

enum Layer { TOP = 0, BACK = 1 };

static const char *LAYER_NAME[2] = {"Fijo · encima", "Fijo · fondo"};
static const char *LAYER_VALUE[2] = {"top", "back"};
static bool fixedReady = false; // falso mientras OBS carga o cierra una colección

static std::string LayerOf(obs_source_t *source)
{
	obs_data_t *data = obs_source_get_private_settings(source);
	const std::string value = obs_data_get_string(data, FIXED_MARK);
	obs_data_release(data);
	return value;
}

// Referencia propia a la escena fija, o nullptr si todavía no existe.
static obs_source_t *FixedScene(Layer layer)
{
	struct Find {
		const char *value;
		obs_source_t *found;
	} find = {LAYER_VALUE[layer], nullptr};
	obs_enum_scenes(
		[](void *param, obs_source_t *source) {
			auto *f = static_cast<Find *>(param);
			if (LayerOf(source) != f->value)
				return true;
			f->found = obs_source_get_ref(source);
			return false;
		},
		&find);
	return find.found;
}

static std::vector<obs_sceneitem_t *> Items(obs_scene_t *scene) // de abajo hacia arriba
{
	std::vector<obs_sceneitem_t *> items;
	obs_scene_enum_items(
		scene,
		[](obs_scene_t *, obs_sceneitem_t *item, void *param) {
			static_cast<std::vector<obs_sceneitem_t *> *>(param)->push_back(item);
			return true;
		},
		&items);
	return items;
}

static obs_sceneitem_t *ItemOf(obs_scene_t *scene, obs_source_t *source)
{
	for (obs_sceneitem_t *item : Items(scene))
		if (obs_sceneitem_get_source(item) == source)
			return item;
	return nullptr;
}

// Las escenas comunes (todas menos las fijas), en el orden de OBS.
static std::vector<std::string> NormalScenes()
{
	std::vector<std::string> names;
	obs_frontend_source_list list = {};
	obs_frontend_get_scenes(&list);
	for (size_t i = 0; i < list.sources.num; i++)
		if (LayerOf(list.sources.array[i]).empty())
			names.emplace_back(obs_source_get_name(list.sources.array[i]));
	obs_frontend_source_list_free(&list);
	return names;
}

static obs_source_t *GraphicsSource()
{
	obs_source_t *source = obs_get_source_by_name(SOURCE_NAME);
	if (source)
		return source;
	obs_data_t *settings = obs_data_create();
	obs_data_set_string(settings, "url", OVERLAY_URL);
	obs_data_set_int(settings, "width", 1920);
	obs_data_set_int(settings, "height", 1080);
	obs_data_set_bool(settings, "reroute_audio", true);
	source = obs_source_create("browser_source", SOURCE_NAME, settings, nullptr);
	obs_data_release(settings);
	return source;
}

// Los gráficos pasan a "encima" y se quitan las copias que hubiera en cada escena.
static void GraphicsToTop()
{
	obs_source_t *top = FixedScene(TOP);
	obs_source_t *graphics = top ? GraphicsSource() : nullptr;
	if (graphics) {
		obs_scene_t *scene = obs_scene_from_source(top);
		if (!ItemOf(scene, graphics)) {
			obs_sceneitem_t *item = obs_scene_add(scene, graphics);
			obs_video_info video;
			if (item && obs_get_video_info(&video)) {
				vec2 size;
				vec2_set(&size, float(video.base_width), float(video.base_height));
				obs_sceneitem_set_bounds_type(item, OBS_BOUNDS_SCALE_INNER);
				obs_sceneitem_set_bounds(item, &size);
			}
		}
		for (const std::string &name : NormalScenes()) {
			obs_source_t *source = obs_get_source_by_name(name.c_str());
			obs_sceneitem_t *item = source ? ItemOf(obs_scene_from_source(source), graphics) : nullptr;
			if (item)
				obs_sceneitem_remove(item);
			obs_source_release(source);
		}
	}
	obs_source_release(graphics);
	obs_source_release(top);
}

// El video al aire tiene su propia fuente, debajo de los gráficos, para mandar su sonido a la llamada.
static void VideoToTop(obs_scene_t *scene)
{
	obs_source_t *clip = obs_get_source_by_name(VIDEO_NAME);
	if (!clip) {
		obs_data_t *settings = obs_data_create();
		obs_data_set_string(settings, "url", VIDEO_URL);
		obs_data_set_int(settings, "width", 1920);
		obs_data_set_int(settings, "height", 1080);
		obs_data_set_bool(settings, "reroute_audio", true);
		clip = obs_source_create("browser_source", VIDEO_NAME, settings, nullptr);
		obs_data_release(settings);
		if (clip) // para escucharlo por los auriculares
			obs_source_set_monitoring_type(clip, OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT);
	}
	if (clip && !ItemOf(scene, clip)) {
		obs_sceneitem_t *item = obs_scene_add(scene, clip);
		obs_video_info video;
		if (item && obs_get_video_info(&video)) {
			vec2 size;
			vec2_set(&size, float(video.base_width), float(video.base_height));
			obs_sceneitem_set_bounds_type(item, OBS_BOUNDS_SCALE_INNER);
			obs_sceneitem_set_bounds(item, &size);
			obs_sceneitem_set_order(item, OBS_ORDER_MOVE_BOTTOM);
		}
	}
	obs_source_release(clip);
}

static void CreateFixedScene(Layer layer)
{
	std::string name = LAYER_NAME[layer];
	for (int n = 2;; n++) {
		obs_source_t *taken = obs_get_source_by_name(name.c_str());
		if (!taken)
			break;
		obs_source_release(taken);
		name = std::string(LAYER_NAME[layer]) + " " + std::to_string(n);
	}
	obs_scene_t *scene = obs_scene_create(name.c_str());
	if (!scene)
		return;
	obs_data_t *data = obs_source_get_private_settings(obs_scene_get_source(scene));
	obs_data_set_string(data, FIXED_MARK, LAYER_VALUE[layer]);
	obs_data_release(data);
	obs_scene_release(scene);
}

// Deja cada escena común con el fondo abajo de todo y la capa fija arriba de todo.
static void SyncFixed()
{
	if (!fixedReady)
		return;
	obs_source_t *layers[2] = {FixedScene(TOP), FixedScene(BACK)};
	if (!layers[TOP] || !layers[BACK]) {
		const bool newTop = !layers[TOP];
		for (int i = 0; i < 2; i++) {
			if (!layers[i])
				CreateFixedScene(Layer(i));
			obs_source_release(layers[i]);
		}
		if (newTop)
			GraphicsToTop();
		return; // el próximo repaso las agrega a las demás
	}
	VideoToTop(obs_scene_from_source(layers[TOP]));
	for (const std::string &name : NormalScenes()) {
		obs_source_t *source = obs_get_source_by_name(name.c_str());
		if (!source)
			continue;
		obs_scene_t *scene = obs_scene_from_source(source);
		for (int i = 0; i < 2; i++) {
			obs_sceneitem_t *item = ItemOf(scene, layers[i]);
			if (!item) {
				item = obs_scene_add(scene, layers[i]);
				if (!item)
					continue;
				obs_sceneitem_set_locked(item, true);
			}
			const std::vector<obs_sceneitem_t *> items = Items(scene);
			if (i == TOP && items.back() != item)
				obs_sceneitem_set_order(item, OBS_ORDER_MOVE_TOP);
			if (i == BACK && items.front() != item)
				obs_sceneitem_set_order(item, OBS_ORDER_MOVE_BOTTOM);
		}
		obs_source_release(source);
	}
	obs_source_release(layers[TOP]);
	obs_source_release(layers[BACK]);
}

static bool LayerShown(const char *sceneName, Layer layer)
{
	obs_source_t *source = obs_get_source_by_name(sceneName);
	obs_source_t *fixed = FixedScene(layer);
	obs_sceneitem_t *item = source && fixed ? ItemOf(obs_scene_from_source(source), fixed) : nullptr;
	const bool shown = !item || obs_sceneitem_visible(item);
	obs_source_release(fixed);
	obs_source_release(source);
	return shown;
}

static void ShowLayer(const std::string &sceneName, Layer layer, bool on)
{
	obs_source_t *source = obs_get_source_by_name(sceneName.c_str());
	obs_source_t *fixed = FixedScene(layer);
	obs_sceneitem_t *item = source && fixed ? ItemOf(obs_scene_from_source(source), fixed) : nullptr;
	if (item)
		obs_sceneitem_set_visible(item, on);
	obs_source_release(fixed);
	obs_source_release(source);
}

/* ---------- panel "Fuentes fijas" ---------- */
class FixedPanel : public QWidget {
public:
	FixedPanel()
	{
		auto *column = new QVBoxLayout(this);
		const char *titles[2] = {"Encima de todas las escenas", "Fondo de todas las escenas"};
		for (int i = 0; i < 2; i++) {
			const Layer layer = Layer(i);
			column->addWidget(new QLabel(QString("<b>%1</b>").arg(titles[i])));
			list[i] = new QListWidget;
			list[i]->setMinimumHeight(70);
			list[i]->setAccessibleName(titles[i]);
			column->addWidget(list[i], 1);
			QObject::connect(list[i], &QListWidget::itemChanged, this,
					 [this, layer](QListWidgetItem *entry) { Toggle(layer, entry); });
			auto *row = new QHBoxLayout;
			auto *add = new QPushButton("Agregar…");
			auto *remove = new QPushButton("Quitar");
			auto *edit = new QPushButton("Editar");
			edit->setToolTip("Abre esta capa para acomodar, ordenar o crear fuentes");
			row->addWidget(add);
			row->addWidget(remove);
			row->addWidget(edit);
			column->addLayout(row);
			QObject::connect(add, &QPushButton::clicked, this, [this, layer, add]() { Add(layer, add); });
			QObject::connect(remove, &QPushButton::clicked, this, [this, layer]() { Remove(layer); });
			QObject::connect(edit, &QPushButton::clicked, this, [layer]() { Edit(layer); });
		}
		column->addWidget(new QLabel("<b>En qué escenas se ven</b>"));
		tree = new QTreeWidget;
		tree->setColumnCount(3);
		tree->setHeaderLabels({"Escena", "Encima", "Fondo"});
		tree->setRootIsDecorated(false);
		tree->header()->setStretchLastSection(false);
		tree->header()->setSectionResizeMode(0, QHeaderView::Stretch);
		tree->header()->setSectionResizeMode(1, QHeaderView::ResizeToContents);
		tree->header()->setSectionResizeMode(2, QHeaderView::ResizeToContents);
		column->addWidget(tree, 1);
		QObject::connect(tree, &QTreeWidget::itemChanged, this, [this](QTreeWidgetItem *entry, int i) {
			if (!filling && i > 0)
				ShowLayer(entry->text(0).toStdString(), i == 1 ? TOP : BACK,
					  entry->checkState(i) == Qt::Checked);
		});
		auto *hint = new QLabel("Destildar oculta la capa en esa escena (y silencia sus micrófonos ahí).");
		hint->setWordWrap(true);
		column->addWidget(hint);
	}

	// Solo se redibuja cuando algo cambió, para no perder la selección.
	void Refresh()
	{
		if (!isVisible() || !fixedReady)
			return;
		std::string now;
		std::vector<std::pair<std::string, bool>> content[2];
		for (int i = 0; i < 2; i++) {
			obs_source_t *fixed = FixedScene(Layer(i));
			if (fixed) {
				const auto items = Items(obs_scene_from_source(fixed));
				for (auto it = items.rbegin(); it != items.rend(); ++it)
					content[i].emplace_back(obs_source_get_name(obs_sceneitem_get_source(*it)),
								obs_sceneitem_visible(*it));
			}
			obs_source_release(fixed);
			for (const auto &entry : content[i])
				now += entry.first + (entry.second ? "+" : "-") + "\n";
			now += "|";
		}
		const std::vector<std::string> scenes = NormalScenes();
		for (const std::string &name : scenes)
			now += name + (LayerShown(name.c_str(), TOP) ? "1" : "0") +
			       (LayerShown(name.c_str(), BACK) ? "1" : "0") + "\n";
		if (now == last)
			return;
		last = now;

		filling = true;
		for (int i = 0; i < 2; i++) {
			list[i]->clear();
			for (const auto &entry : content[i]) {
				auto *row = new QListWidgetItem(QString::fromStdString(entry.first), list[i]);
				row->setFlags(row->flags() | Qt::ItemIsUserCheckable);
				row->setCheckState(entry.second ? Qt::Checked : Qt::Unchecked);
			}
		}
		tree->clear();
		for (const std::string &name : scenes) {
			auto *row = new QTreeWidgetItem(tree, {QString::fromStdString(name)});
			for (int i = 0; i < 2; i++)
				row->setCheckState(i + 1, LayerShown(name.c_str(), Layer(i)) ? Qt::Checked
											     : Qt::Unchecked);
		}
		filling = false;
	}

private:
	QListWidget *list[2];
	QTreeWidget *tree;
	std::string last;
	bool filling = false;

	void Toggle(Layer layer, QListWidgetItem *entry)
	{
		if (filling)
			return;
		obs_source_t *fixed = FixedScene(layer);
		obs_source_t *source = obs_get_source_by_name(entry->text().toUtf8().constData());
		obs_sceneitem_t *item = fixed && source ? ItemOf(obs_scene_from_source(fixed), source) : nullptr;
		if (item)
			obs_sceneitem_set_visible(item, entry->checkState() == Qt::Checked);
		obs_source_release(source);
		obs_source_release(fixed);
	}

	void Add(Layer layer, QWidget *under)
	{
		std::vector<std::string> names;
		obs_enum_sources(
			[](void *param, obs_source_t *source) {
				if (!obs_source_is_group(source) && !obs_source_is_scene(source))
					static_cast<std::vector<std::string> *>(param)->emplace_back(
						obs_source_get_name(source));
				return true;
			},
			&names);
		QMenu menu;
		obs_source_t *fixed = FixedScene(layer);
		if (!fixed)
			return;
		for (const std::string &name : names) {
			obs_source_t *source = obs_get_source_by_name(name.c_str());
			if (source && !ItemOf(obs_scene_from_source(fixed), source))
				menu.addAction(QString::fromStdString(name))->setData(QString::fromStdString(name));
			obs_source_release(source);
		}
		obs_source_release(fixed);
		if (menu.isEmpty())
			menu.addAction("No hay otras fuentes: creala con Editar")->setEnabled(false);
		QAction *chosen = menu.exec(under->mapToGlobal(QPoint(0, under->height())));
		if (chosen && chosen->isEnabled())
			Move(layer, chosen->data().toString().toStdString());
	}

	// Pasa una fuente a la capa fija, con la posición que tenía, y la saca de las escenas sueltas.
	void Move(Layer layer, const std::string &name)
	{
		obs_source_t *source = obs_get_source_by_name(name.c_str());
		obs_source_t *fixed = FixedScene(layer);
		if (source && fixed) {
			std::vector<std::string> scenes = NormalScenes();
			obs_source_t *other = FixedScene(layer == TOP ? BACK : TOP);
			if (other)
				scenes.emplace_back(obs_source_get_name(other));
			obs_source_release(other);
			// Se vuelven a buscar después de preguntar, por si algo cambió mientras tanto.
			auto find = [&]() {
				std::vector<obs_sceneitem_t *> found;
				for (const std::string &scene : scenes) {
					obs_source_t *s = obs_get_source_by_name(scene.c_str());
					obs_sceneitem_t *item = s ? ItemOf(obs_scene_from_source(s), source) : nullptr;
					if (item)
						found.push_back(item);
					obs_source_release(s);
				}
				return found;
			};
			std::vector<obs_sceneitem_t *> copies = find();
			const bool go = copies.empty() ||
					QMessageBox::question(this, "Fuentes fijas",
							      QString("«%1» pasa a estar fija y se quita de %2 "
								      "escena(s) donde estaba. ¿Seguir?")
								      .arg(QString::fromStdString(name))
								      .arg(copies.size())) == QMessageBox::Yes;
			copies = find();
			obs_sceneitem_t *item = go ? obs_scene_add(obs_scene_from_source(fixed), source) : nullptr;
			if (item && !copies.empty()) {
				obs_transform_info t;
				obs_sceneitem_crop crop;
				obs_sceneitem_get_info2(copies.front(), &t);
				obs_sceneitem_get_crop(copies.front(), &crop);
				obs_sceneitem_set_info2(item, &t);
				obs_sceneitem_set_crop(item, &crop);
				for (obs_sceneitem_t *copy : copies)
					obs_sceneitem_remove(copy);
			}
		}
		obs_source_release(fixed);
		obs_source_release(source);
	}

	void Remove(Layer layer)
	{
		QListWidgetItem *entry = list[layer]->currentItem();
		if (!entry)
			return;
		const QString name = entry->text(); // la lista puede redibujarse mientras se pregunta
		if (QMessageBox::question(this, "Fuentes fijas", QString("¿Quitar «%1» de la capa fija?").arg(name)) !=
		    QMessageBox::Yes)
			return;
		obs_source_t *fixed = FixedScene(layer);
		obs_source_t *source = obs_get_source_by_name(name.toUtf8().constData());
		obs_sceneitem_t *item = fixed && source ? ItemOf(obs_scene_from_source(fixed), source) : nullptr;
		if (item)
			obs_sceneitem_remove(item);
		obs_source_release(source);
		obs_source_release(fixed);
	}

	// Al aire se edita en modo estudio, para que no salga la capa suelta en la transmisión.
	static void Edit(Layer layer)
	{
		obs_source_t *fixed = FixedScene(layer);
		if (!fixed)
			return;
		if (obs_frontend_streaming_active() || obs_frontend_recording_active())
			obs_frontend_set_preview_program_mode(true);
		if (obs_frontend_preview_program_mode_active())
			obs_frontend_set_current_preview_scene(fixed);
		else
			obs_frontend_set_current_scene(fixed);
		obs_source_release(fixed);
	}
};
