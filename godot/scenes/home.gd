extends Control

signal started(scene_index: int)
signal continued

enum Page { HOME, SETTINGS, ABOUT, SCENES }

var _page: int = Page.HOME
var _busy := false
var _bg: TextureRect
var _panel: TextureRect
var _home_layer: Control
var _settings_layer: Control
var _about_layer: Control
var _scene_layer: Control
var _setting_values: Dictionary = {}
var _scene_thumbs: Array[TextureButton] = []
var _scene_plays: Array[TextureRect] = []
var _scene_scores: Array[TextureRect] = []
var _score_box: HBoxContainer
var _suits: Array[TextureRect] = []
var _suit_vel: Array[Vector2] = []
var _suit_radius: Array[float] = []
var _suit_scale: Array[Vector2] = []
var _suit_phys_ready := false

const SUIT_GRAVITY := 175.0
const SUIT_RESTITUTION := 0.88
const SUIT_MIN_BOUNCE := 76.0
const SUIT_AIR_DRAG := 0.07
const SUIT_SQUASH_RECOVER := 5.0
const SUIT_MIN_SIDE := 95.0
const SUIT_MAX_SIDE := 165.0


func _ready() -> void:
	set_anchors_preset(PRESET_FULL_RECT)
	_build()
	_show_page(Page.HOME, false)
	set_process(true)
	call_deferred("_start_suit_anims")


func _build() -> void:
	_bg = TextureRect.new()
	_bg.texture = load("res://assets/backgrounds/home_bg-hd.png")
	_bg.set_anchors_preset(PRESET_FULL_RECT)
	_bg.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_bg.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	_bg.mouse_filter = MOUSE_FILTER_IGNORE
	add_child(_bg)

	_panel = TextureRect.new()
	_panel.texture = load("res://assets/backgrounds/home_panel-hd.png")
	_panel.set_anchors_preset(PRESET_TOP_WIDE)
	_panel.offset_bottom = 180
	_panel.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_panel.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	_panel.mouse_filter = MOUSE_FILTER_IGNORE
	add_child(_panel)

	_home_layer = _make_layer()
	_settings_layer = _make_layer()
	_about_layer = _make_layer()
	_scene_layer = _make_layer()
	_build_home()
	_build_settings()
	_build_about()
	_build_scenes()


func _make_layer() -> Control:
	var layer := Control.new()
	layer.set_anchors_preset(PRESET_FULL_RECT)
	layer.mouse_filter = MOUSE_FILTER_IGNORE
	add_child(layer)
	return layer


func _build_home() -> void:
	var atlas := AtlasDB.home_atlas_id()
	_suits.clear()
	_suits.append(_add_suit(_home_layer, atlas, "home_spade.png", Vector2(0.38, 0.16)))
	_suits.append(_add_suit(_home_layer, atlas, "home_heart.png", Vector2(0.46, 0.18)))
	_suits.append(_add_suit(_home_layer, atlas, "home_club.png", Vector2(0.54, 0.17)))
	_suits.append(_add_suit(_home_layer, atlas, "home_diamond.png", Vector2(0.62, 0.15)))
	_sprite(_home_layer, atlas, "home_logo.png", Vector2(0.5, 0.38), 0.55)
	var start := _sprite_button(_home_layer, atlas, "home_start.png", Vector2(0.5, 0.52), 0.55)
	var settings := _sprite_button(_home_layer, atlas, "home_settings.png", Vector2(0.5, 0.64), 0.55)
	var about := _sprite_button(_home_layer, atlas, "home_about.png", Vector2(0.5, 0.76), 0.55)
	start.pressed.connect(_on_start_pressed)
	settings.pressed.connect(func(): _show_page(Page.SETTINGS, true))
	about.pressed.connect(func(): _show_page(Page.ABOUT, true))


func _build_settings() -> void:
	var atlas := AtlasDB.home_atlas_id()
	var rows := [
		["settings_flip.png", "draw"],
		["settings_animation.png", "anim"],
		["settings_autoflip.png", "auto"],
		["settings_shakecard.png", "shake"],
	]
	for i in rows.size():
		var y := 0.28 + i * 0.14
		_sprite(_settings_layer, atlas, rows[i][0], Vector2(0.38, y), 0.5)
		var value := _sprite_button(_settings_layer, atlas, "settings_on.png", Vector2(0.66, y), 0.5)
		_setting_values[rows[i][1]] = value
		var key: String = rows[i][1]
		value.pressed.connect(func(): _toggle_setting(key))
	var back := _sprite_button(_settings_layer, atlas, "btn_menu.png", Vector2(0.08, 0.90), 0.55)
	back.pressed.connect(func(): _show_page(Page.HOME, true))
	_refresh_settings()


func _build_about() -> void:
	var atlas := AtlasDB.home_atlas_id()
	var credits := TextureRect.new()
	credits.texture = AtlasDB.frame_region(atlas, Rect2(372, 1, 382, 238))
	credits.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	credits.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	credits.mouse_filter = MOUSE_FILTER_IGNORE
	_place_center(credits, Vector2(0.5, 0.5), Vector2(382, 238) * 1.05)
	_about_layer.add_child(credits)
	var back := _sprite_button(_about_layer, atlas, "btn_menu.png", Vector2(0.08, 0.90), 0.55)
	back.pressed.connect(func(): _show_page(Page.HOME, true))


func _build_scenes() -> void:
	_sprite(_scene_layer, AtlasDB.home_atlas_id(), "my_score.png", Vector2(0.18, 0.12), 0.7)
	_score_box = HBoxContainer.new()
	_score_box.alignment = BoxContainer.ALIGNMENT_BEGIN
	_place_center(_score_box, Vector2(0.38, 0.12), Vector2(220, 40))
	_scene_layer.add_child(_score_box)

	var positions := [
		Vector2(0.28, 0.38),
		Vector2(0.72, 0.38),
		Vector2(0.28, 0.72),
		Vector2(0.72, 0.72),
	]
	for i in 4:
		var thumb := TextureButton.new()
		thumb.ignore_texture_size = true
		thumb.stretch_mode = TextureButton.STRETCH_KEEP_ASPECT_CENTERED
		_place_center(thumb, positions[i], Vector2(240, 170))
		var index := i
		thumb.pressed.connect(func():
			if Settings.is_scene_unlocked(index):
				Settings.card_back = index
				started.emit(index)
		)
		_scene_layer.add_child(thumb)
		_scene_thumbs.append(thumb)

		var play := TextureRect.new()
		play.texture = AtlasDB.frame("scene", "scene_play.png")
		play.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		play.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		play.mouse_filter = MOUSE_FILTER_IGNORE
		_place_center(play, positions[i], Vector2(72, 72))
		_scene_layer.add_child(play)
		_scene_plays.append(play)

		var score := TextureRect.new()
		score.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		score.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		score.mouse_filter = MOUSE_FILTER_IGNORE
		_place_center(score, positions[i] + Vector2(0.0, 0.12), Vector2(120, 42))
		_scene_layer.add_child(score)
		_scene_scores.append(score)

	var back := _sprite_button(_scene_layer, "scene", "btn_menu_1.png", Vector2(0.08, 0.90), 0.55)
	back.pressed.connect(func(): _show_page(Page.HOME, true))
	_refresh_scenes()


func _toggle_setting(key: String) -> void:
	match key:
		"draw":
			Settings.draw_count = 1 if Settings.draw_count == 3 else 3
		"anim":
			Settings.start_animation = not Settings.start_animation
		"auto":
			Settings.auto_flip = not Settings.auto_flip
		"shake":
			Settings.shake_card = not Settings.shake_card
	Settings.save_all()
	_refresh_settings()
	var button: TextureButton = _setting_values[key]
	button.pivot_offset = button.size * 0.5
	var tween := create_tween()
	tween.tween_property(button, "scale", Vector2(0.2, 0.2), 0.08)
	tween.tween_property(button, "scale", Vector2.ONE, 0.12).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


func _refresh_settings() -> void:
	var atlas := AtlasDB.home_atlas_id()
	_setting_values["draw"].texture_normal = AtlasDB.frame(atlas, "settings_flip_1.png" if Settings.draw_count == 1 else "settings_flip_3.png")
	_setting_values["anim"].texture_normal = AtlasDB.frame(atlas, "settings_on.png" if Settings.start_animation else "settings_off.png")
	_setting_values["auto"].texture_normal = AtlasDB.frame(atlas, "settings_on.png" if Settings.auto_flip else "settings_off.png")
	_setting_values["shake"].texture_normal = AtlasDB.frame(atlas, "settings_on.png" if Settings.shake_card else "settings_off.png")


func _refresh_scenes() -> void:
	for child in _score_box.get_children():
		child.queue_free()
	for ch in str(Settings.score):
		var digit := TextureRect.new()
		digit.texture = AtlasDB.frame("scene", "font_%s.png" % ch)
		digit.custom_minimum_size = Vector2(22, 32)
		digit.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		digit.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		_score_box.add_child(digit)

	for i in 4:
		var unlocked := Settings.is_scene_unlocked(i)
		_scene_thumbs[i].disabled = not unlocked
		if unlocked:
			_scene_thumbs[i].texture_normal = AtlasDB.frame("scene", "scene_%d.png" % (i + 1))
			_scene_plays[i].visible = true
			_scene_scores[i].visible = false
		else:
			_scene_thumbs[i].texture_normal = AtlasDB.frame("scene", "scene_lock_%d.png" % (i + 1))
			_scene_plays[i].visible = false
			_scene_scores[i].texture = AtlasDB.frame("scene", "score_%d.png" % Settings.SCENE_UNLOCK[i])
			_scene_scores[i].visible = true


func _show_page(page: int, animate: bool) -> void:
	if _busy:
		return
	_page = page
	_home_layer.visible = page == Page.HOME
	_settings_layer.visible = page == Page.SETTINGS
	_about_layer.visible = page == Page.ABOUT
	_scene_layer.visible = page == Page.SCENES
	_panel.visible = page == Page.HOME or page == Page.SCENES
	if page == Page.SETTINGS:
		_refresh_settings()
	if page == Page.SCENES:
		_refresh_scenes()
	if animate:
		var layer := _layer_for(page)
		layer.modulate.a = 0.0
		var tween := create_tween()
		tween.tween_property(layer, "modulate:a", 1.0, 0.2)


func _layer_for(page: int) -> Control:
	match page:
		Page.SETTINGS:
			return _settings_layer
		Page.ABOUT:
			return _about_layer
		Page.SCENES:
			return _scene_layer
		_:
			return _home_layer


func _add_suit(parent: Control, atlas: String, frame_name: String, anchor: Vector2) -> TextureRect:
	return _sprite(parent, atlas, frame_name, anchor, 0.7)


func _process(delta: float) -> void:
	if _page != Page.HOME or not _suit_phys_ready:
		return
	_step_suit_physics(delta)


func _start_suit_anims() -> void:
	_suit_vel.clear()
	_suit_radius.clear()
	_suit_scale.clear()
	for suit in _suits:
		if not is_instance_valid(suit):
			continue
		suit.pivot_offset = suit.size * 0.5
		var side := -1.0 if randi() % 2 == 0 else 1.0
		_suit_vel.append(Vector2(side * randf_range(SUIT_MIN_SIDE, SUIT_MAX_SIDE), randf_range(-108.0, -54.0)))
		_suit_radius.append(minf(suit.size.x, suit.size.y) * 0.43)
		_suit_scale.append(Vector2.ONE)
	_suit_phys_ready = _suit_vel.size() == _suits.size()


func _step_suit_physics(delta: float) -> void:
	if delta <= 0.0:
		return
	var remain := delta
	while remain > 0.0:
		var step := minf(remain, 1.0 / 90.0)
		_integrate_suits(step)
		remain -= step
	_apply_suit_poses()


func _integrate_suits(delta: float) -> void:
	var bounds := _suit_bounds()
	for i in _suits.size():
		var vel := _suit_vel[i]
		vel.y += SUIT_GRAVITY * delta
		vel *= maxf(0.0, 1.0 - SUIT_AIR_DRAG * delta)
		_suit_vel[i] = vel
		var suit := _suits[i]
		suit.position += vel * delta
		_resolve_suit_walls(i, bounds)
		_suit_scale[i] = _suit_scale[i].lerp(Vector2.ONE, 1.0 - exp(-SUIT_SQUASH_RECOVER * delta))
	for i in _suits.size():
		for j in range(i + 1, _suits.size()):
			_resolve_suit_pair(i, j)


func _suit_bounds() -> Rect2:
	var view := size
	if view.x < 10.0 or view.y < 10.0:
		view = Vector2(1280, 720)
	return Rect2(view.x * 0.12, 4.0, view.x * 0.76, 172.0)


func _suit_center(index: int) -> Vector2:
	var suit := _suits[index]
	return suit.position + suit.size * 0.5


func _set_suit_center(index: int, center: Vector2) -> void:
	_suits[index].position = center - _suits[index].size * 0.5


func _resolve_suit_walls(index: int, bounds: Rect2) -> void:
	var radius := _suit_radius[index]
	var center := _suit_center(index)
	var vel := _suit_vel[index]
	var hit := false
	if center.x - radius < bounds.position.x:
		center.x = bounds.position.x + radius
		vel.x = absf(vel.x) * SUIT_RESTITUTION
		hit = true
	elif center.x + radius > bounds.end.x:
		center.x = bounds.end.x - radius
		vel.x = -absf(vel.x) * SUIT_RESTITUTION
		hit = true
	if center.y - radius < bounds.position.y:
		center.y = bounds.position.y + radius
		vel.y = absf(vel.y) * SUIT_RESTITUTION
		hit = true
	elif center.y + radius > bounds.end.y:
		center.y = bounds.end.y - radius
		var bounce := maxf(absf(vel.y) * SUIT_RESTITUTION, SUIT_MIN_BOUNCE)
		vel.y = -bounce
		if absf(vel.x) < SUIT_MIN_SIDE:
			var dir := -1.0 if vel.x < 0.0 else 1.0
			if absf(vel.x) < 8.0:
				dir = -1.0 if randi() % 2 == 0 else 1.0
			vel.x = dir * randf_range(SUIT_MIN_SIDE, SUIT_MAX_SIDE)
		else:
			vel.x = clampf(vel.x, -SUIT_MAX_SIDE, SUIT_MAX_SIDE)
		_suit_scale[index] = Vector2(1.16, 0.82)
		hit = true
	if hit:
		_set_suit_center(index, center)
		_suit_vel[index] = vel


func _resolve_suit_pair(i: int, j: int) -> void:
	var c1 := _suit_center(i)
	var c2 := _suit_center(j)
	var delta := c2 - c1
	var dist := delta.length()
	var min_dist := _suit_radius[i] + _suit_radius[j]
	if dist >= min_dist:
		return
	var normal := Vector2.RIGHT if dist < 0.001 else delta / dist
	var overlap := min_dist - maxf(dist, 0.001)
	_set_suit_center(i, c1 - normal * overlap * 0.5)
	_set_suit_center(j, c2 + normal * overlap * 0.5)
	var rel := _suit_vel[i] - _suit_vel[j]
	var closing := rel.dot(normal)
	if closing <= 0.0:
		return
	var impulse := (1.0 + SUIT_RESTITUTION) * closing * 0.5
	_suit_vel[i] -= normal * impulse
	_suit_vel[j] += normal * impulse
	_suit_scale[i] = Vector2(1.1, 0.88)
	_suit_scale[j] = Vector2(1.1, 0.88)


func _apply_suit_poses() -> void:
	for i in _suits.size():
		var suit := _suits[i]
		if is_instance_valid(suit):
			suit.scale = _suit_scale[i]


func _on_start_pressed() -> void:
	if Settings.has_saved_game:
		continued.emit()
		return
	_show_page(Page.SCENES, true)


func _sprite(parent: Control, atlas: String, frame_name: String, anchor: Vector2, scale: float) -> TextureRect:
	var rect := TextureRect.new()
	rect.texture = AtlasDB.frame(atlas, frame_name)
	rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	rect.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	rect.mouse_filter = MOUSE_FILTER_IGNORE
	var size := AtlasDB.frame_size(atlas, frame_name) * scale
	_place_center(rect, anchor, size)
	parent.add_child(rect)
	return rect


func _sprite_button(parent: Control, atlas: String, frame_name: String, anchor: Vector2, scale: float) -> TextureButton:
	var button := TextureButton.new()
	button.texture_normal = AtlasDB.frame(atlas, frame_name)
	button.ignore_texture_size = true
	button.stretch_mode = TextureButton.STRETCH_KEEP_ASPECT_CENTERED
	var size := AtlasDB.frame_size(atlas, frame_name) * scale
	_place_center(button, anchor, size)
	parent.add_child(button)
	return button


func _place_center(node: Control, anchor: Vector2, size: Vector2) -> void:
	node.anchor_left = anchor.x
	node.anchor_top = anchor.y
	node.anchor_right = anchor.x
	node.anchor_bottom = anchor.y
	node.offset_left = -size.x * 0.5
	node.offset_top = -size.y * 0.5
	node.offset_right = size.x * 0.5
	node.offset_bottom = size.y * 0.5
	node.custom_minimum_size = size
	node.size = size
