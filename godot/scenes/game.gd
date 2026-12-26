extends Control

signal exited

enum DragSource { NONE, WASTE, FOUNDATION, TABLEAU }

const FLIP_SHADER := preload("res://view/card_flip.gdshader")
const FLIP_DURATION := 0.6
const TABLEAU_FLIP_DURATION := 0.28
const FLIP_DELAY := 0.15
const FLIP_BACK_DELAY := 0.1
const FLIP_SCALE := 1.1
const WASTE_FAN_RATIO := 0.30
const WASTE_EXPAND_DURATION := 0.2
const TABLEAU_DOWN_FAN := 14.0
const DRAG_WOBBLE_MAX := 14.0
const DRAG_WOBBLE_STIFFNESS := 112.0
const DRAG_WOBBLE_DAMPING := 10.4
const DRAG_WOBBLE_VEL_GAIN := 0.018
const DRAG_LAG_STIFFNESS := 128.0
const DRAG_LAG_DAMPING := 16.5

var state := GameState.new()
var _bg: TextureRect
var _board: Control
var _status: Label
var _menu_btn: TextureButton
var _pause_layer: ColorRect
var _bonus_layer: ColorRect
var _busy := false
var _bonus_buttons: Array[TextureButton] = []
var _bonus_choice := -1
var _pause_slide_nodes: Array[Control] = []
var _pause_rest_offsets: Array[Vector2] = []
var _pause_animating := false
var _bonus_busy := false
var _bonus_finished := false
var _hide_tableau_faces := false
var _refresh_after_busy := false
var _flip_hide_ids: Dictionary = {}
var _card_size := Vector2(96, 117)
var _stock_pos := Vector2.ZERO
var _waste_pos := Vector2.ZERO
var _foundation_pos: Array[Vector2] = []
var _tableau_pos: Array[Vector2] = []
var _drag_source: int = DragSource.NONE
var _drag_index: int = -1
var _drag_col: int = -1
var _drag_cards: Array[PlayingCard] = []
var _drag_offset := Vector2.ZERO
var _drag_pos := Vector2.ZERO
var _dragging := false
var _drag_vel := Vector2.ZERO
var _drag_sample := Vector2.ZERO
var _drag_angles: Array[float] = []
var _drag_ang_vels: Array[float] = []
var _drag_lags: Array[Vector2] = []
var _drag_lag_vels: Array[Vector2] = []
var _drag_sprites: Array[TextureRect] = []
var _paused := false
var _bonus_points := 0
var _bonus_revealed := false
var _last_click_ms := 0
var _last_click_key := ""
var _sfx_flip: AudioStreamPlayer
var _sfx_drop: AudioStreamPlayer
var _sfx_fire: AudioStreamPlayer
var _debug_scenario := ""


func _ready() -> void:
	set_anchors_preset(PRESET_FULL_RECT)
	_build_chrome()
	_layout()
	resized.connect(_on_resized)
	set_process(true)


func _process(delta: float) -> void:
	if not _dragging or _paused or _busy or _bonus_layer.visible:
		return
	if Settings.shake_card:
		_step_drag_wobble(delta)
	if _drag_sprites.size() != _drag_cards.size():
		_refresh()
	else:
		_apply_drag_wobble()


func start_new_game() -> void:
	_debug_scenario = ""
	_start_deal(-1)


func start_debug_game(scenario: String, p_seed: int) -> void:
	_debug_scenario = scenario
	if scenario.is_empty():
		_start_deal(p_seed)
		return
	_start_debug_layout(p_seed)


func restart_current_game() -> void:
	if _debug_scenario.is_empty():
		_start_deal(state.seed_value)
		return
	_start_debug_layout(state.seed_value)


func _start_deal(p_seed: int) -> void:
	state.new_game(p_seed, Settings.draw_count, Settings.auto_flip)
	_reset_round_ui()
	if Settings.start_animation:
		_hide_tableau_faces = true
		_busy = true
	_refresh()
	Settings.store_game(state)
	if Settings.start_animation:
		_play_deal_animation()


func _start_debug_layout(p_seed: int) -> void:
	state.apply_debug_layout(_debug_scenario, p_seed, Settings.draw_count, Settings.auto_flip)
	_reset_round_ui()
	_refresh()
	_maybe_start_auto_collect()


func _reset_round_ui() -> void:
	_paused = false
	_bonus_revealed = false
	_bonus_choice = -1
	_bonus_busy = false
	_bonus_finished = false
	_pause_layer.visible = false
	_pause_layer.modulate.a = 1.0
	_restore_pause_bar()
	_bonus_layer.visible = false
	_hide_tableau_faces = false
	_busy = false


func continue_game() -> void:
	if Settings.has_saved_game:
		state.from_dict(Settings.saved_game)
	else:
		state.new_game(-1, Settings.draw_count, Settings.auto_flip)
	_refresh()
	_maybe_start_auto_collect()


func _build_chrome() -> void:
	_bg = TextureRect.new()
	_bg.texture = load("res://assets/backgrounds/b%d-hd.png" % Settings.scene_index)
	_bg.set_anchors_preset(PRESET_FULL_RECT)
	_bg.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_bg.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	_bg.mouse_filter = MOUSE_FILTER_IGNORE
	add_child(_bg)

	_board = Control.new()
	_board.set_anchors_preset(PRESET_FULL_RECT)
	_board.mouse_filter = MOUSE_FILTER_STOP
	_board.gui_input.connect(_on_board_input)
	add_child(_board)

	_status = Label.new()
	_status.visible = false
	add_child(_status)

	_menu_btn = TextureButton.new()
	_menu_btn.texture_normal = AtlasDB.frame("home", "btn_menu.png")
	_menu_btn.ignore_texture_size = true
	_menu_btn.stretch_mode = TextureButton.STRETCH_KEEP_ASPECT_CENTERED
	_menu_btn.set_anchors_preset(PRESET_BOTTOM_LEFT)
	_menu_btn.offset_left = 12
	_menu_btn.offset_top = -78
	_menu_btn.offset_right = 76
	_menu_btn.offset_bottom = -12
	_menu_btn.pressed.connect(_toggle_pause)
	add_child(_menu_btn)

	_pause_layer = _make_overlay()
	_pause_layer.color = Color(0, 0, 0, 0.45)
	_add_pause_tips_and_smoke()
	_add_pause_button("pause_resume.png", Vector2(0.32, 0.93), _toggle_pause)
	_add_pause_button("pause_restart.png", Vector2(0.50, 0.93), _restart_from_pause)
	_add_pause_button("pause_exit.png", Vector2(0.68, 0.93), _exit_from_pause)
	add_child(_pause_layer)

	_bonus_layer = _make_overlay()
	_bonus_layer.gui_input.connect(_on_bonus_input)
	add_child(_bonus_layer)

	_sfx_flip = _make_sfx("res://assets/sounds/flip.ogg")
	_sfx_drop = _make_sfx("res://assets/sounds/drop.ogg")
	_sfx_fire = _make_sfx("res://assets/sounds/fire.ogg")


func _add_pause_tips_and_smoke() -> void:
	# Original iPhone pause: tips at screen center-ish, smoke at
	# (tips.left + 25, tips.center.y + 35). Tips original size is 260x36.
	var tips_anchor := Vector2(0.5, 0.46)
	var tips_width := 420.0
	var scale := tips_width / 260.0
	var hd_scale := scale / 2.0
	var view := Vector2(1280, 720)
	var tips_center := Vector2(view.x * tips_anchor.x, view.y * tips_anchor.y)
	var smoke_center := Vector2(
		tips_center.x - tips_width * 0.5 + 25.0 * scale,
		tips_center.y - 35.0 * scale
	)
	_add_pause_atlas_sprite("pause_tips.png", tips_center, hd_scale)
	_add_pause_atlas_sprite("pause_smoke.png", smoke_center, hd_scale)


func _add_pause_atlas_sprite(frame_name: String, center: Vector2, hd_scale: float) -> void:
	var atlas_id := AtlasDB.home_atlas_id()
	var meta: Dictionary = AtlasDB.frame_meta(atlas_id, frame_name)
	var draw_size := Vector2(float(meta.get("w", 1)), float(meta.get("h", 1))) * hd_scale
	var offset := Vector2(float(meta.get("offset_x", 0.0)), float(meta.get("offset_y", 0.0))) * hd_scale
	var rect := TextureRect.new()
	rect.texture = AtlasDB.frame(atlas_id, frame_name)
	rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	rect.stretch_mode = TextureRect.STRETCH_SCALE
	rect.mouse_filter = MOUSE_FILTER_IGNORE
	rect.position = Vector2(
		center.x - draw_size.x * 0.5 + offset.x,
		center.y - draw_size.y * 0.5 - offset.y
	)
	rect.size = draw_size
	_pause_layer.add_child(rect)


func _add_pause_button(frame_name: String, anchor: Vector2, cb: Callable) -> void:
	var button := TextureButton.new()
	button.texture_normal = AtlasDB.frame("home", frame_name)
	button.ignore_texture_size = true
	button.stretch_mode = TextureButton.STRETCH_KEEP_ASPECT_CENTERED
	_place_center(button, anchor, Vector2(200, 56))
	button.pressed.connect(cb)
	_pause_layer.add_child(button)
	_remember_pause_slide(button)


func _remember_pause_slide(node: Control) -> void:
	_pause_slide_nodes.append(node)
	_pause_rest_offsets.append(Vector2(node.offset_top, node.offset_bottom))


func _place_center(node: Control, anchor: Vector2, size: Vector2) -> void:
	node.anchor_left = anchor.x
	node.anchor_top = anchor.y
	node.anchor_right = anchor.x
	node.anchor_bottom = anchor.y
	node.offset_left = -size.x * 0.5
	node.offset_top = -size.y * 0.5
	node.offset_right = size.x * 0.5
	node.offset_bottom = size.y * 0.5
	node.size = size


func _make_overlay() -> ColorRect:
	var layer := ColorRect.new()
	layer.color = Color(0, 0, 0, 0.55)
	layer.set_anchors_preset(PRESET_FULL_RECT)
	layer.visible = false
	layer.mouse_filter = MOUSE_FILTER_STOP
	return layer


func _overlay_button(text: String, cb: Callable) -> Button:
	var button := Button.new()
	button.text = text
	button.custom_minimum_size = Vector2(180, 40)
	button.pressed.connect(cb)
	return button


func _make_sfx(path: String) -> AudioStreamPlayer:
	var player := AudioStreamPlayer.new()
	player.stream = load(path)
	add_child(player)
	return player


func _on_resized() -> void:
	_layout()
	if _busy:
		_refresh_after_busy = true
		return
	_refresh()


func _layout() -> void:
	var view := size
	if view.x < 10 or view.y < 10:
		view = get_viewport_rect().size
	var margin := 28.0
	var gap := 14.0
	var card_w := minf(114.0, (view.x - margin * 2.0 - gap * 6.0) / 7.0)
	_card_size = Vector2(card_w, card_w * 156.0 / 128.0)
	var total_w := _card_size.x * 7.0 + gap * 6.0
	var left := (view.x - total_w) * 0.5
	var top := 72.0
	_stock_pos = Vector2(left, top)
	_waste_pos = Vector2(left + _card_size.x + gap, top)
	_foundation_pos.clear()
	for i in 4:
		_foundation_pos.append(Vector2(left + (_card_size.x + gap) * (3 + i), top))
	_tableau_pos.clear()
	var tableau_top := top + _card_size.y + 28.0
	for i in 7:
		_tableau_pos.append(Vector2(left + (_card_size.x + gap) * i, tableau_top))


func _waste_fan() -> float:
	return _card_size.x * WASTE_FAN_RATIO


func _tableau_down_fan() -> float:
	return TABLEAU_DOWN_FAN


func _tableau_up_fan_base() -> float:
	return 38.0 * (_card_size.y / 156.0)


func _refresh() -> void:
	_drag_sprites.clear()
	for child in _board.get_children():
		_board.remove_child(child)
		child.free()
	_draw_placeholder(_stock_pos, "ph0.png")
	_draw_placeholder(_waste_pos, "ph1.png")
	for i in 4:
		_draw_placeholder(_foundation_pos[i], "ph2.png")
	for i in 7:
		_draw_placeholder(_tableau_pos[i], "ph3.png")

	_draw_pile_back_stack(state.stock, _stock_pos)
	_draw_waste()
	for i in 4:
		_draw_foundation(i)
	for i in 7:
		_draw_tableau(i)
	if _dragging:
		_draw_drag_stack()
	_status.text = "翻 %d 张    空格发牌    Ctrl+Z 撤销    Ctrl+Y 重做    双击上收" % state.draw_count
	if state.is_won() and not _bonus_layer.visible:
		_show_bonus()


func _draw_placeholder(pos: Vector2, frame_name: String) -> void:
	_add_sprite(AtlasDB.frame("cards", frame_name), pos, false, false)


func _draw_pile_back_stack(cards: Array, pos: Vector2) -> void:
	if cards.is_empty():
		return
	_add_card_sprite(cards.back(), pos)


func _draw_waste() -> void:
	if state.waste.is_empty():
		return
	if state.draw_count <= 1:
		_draw_waste_single()
		return
	var fan_start := _waste_fan_start()
	if fan_start > 0:
		_add_card_sprite(state.waste[fan_start - 1], _waste_pos)
	for i in range(fan_start, state.waste.size()):
		if _dragging and _drag_source == DragSource.WASTE and i == state.waste.size() - 1:
			continue
		_add_card_sprite(state.waste[i], _waste_card_pos(i))


func _draw_waste_single() -> void:
	var top_index := state.waste.size() - 1
	var top: PlayingCard = state.waste[top_index]
	var dragging_top := _dragging and _drag_source == DragSource.WASTE
	if top_index > 0:
		_add_card_sprite(state.waste[top_index - 1], _waste_pos)
	if dragging_top:
		return
	_add_card_sprite(top, _waste_pos)


func _draw_foundation(index: int) -> void:
	var pile: Array = state.foundations[index]
	if pile.is_empty():
		return
	var card: PlayingCard = pile.back()
	if _dragging and _drag_source == DragSource.FOUNDATION and _drag_index == index:
		if pile.size() >= 2:
			_add_card_sprite(pile[pile.size() - 2], _foundation_pos[index])
		return
	_add_card_sprite(card, _foundation_pos[index])


func _draw_tableau(col: int) -> void:
	var down: Array = state.tableaus[col]["down"]
	var up: Array = state.tableaus[col]["up"]
	var pos: Vector2 = _tableau_pos[col]
	var down_offset := _tableau_down_fan()
	for i in down.size():
		_add_card_sprite(down[i], pos)
		pos.y += down_offset
	var fan := float(state.tableau_fan_offset(col)) * (_card_size.y / 156.0)
	for i in up.size():
		if _dragging and _drag_source == DragSource.TABLEAU and _drag_col == col and i >= _drag_index:
			continue
		_add_card_sprite(up[i], pos)
		pos.y += fan


func _draw_drag_stack() -> void:
	_drag_sprites.clear()
	var fan := _tableau_up_fan_base()
	for i in _drag_cards.size():
		_drag_sprites.append(_add_card_sprite(_drag_cards[i], _drag_pos + Vector2(0, fan * i), true))
	_apply_drag_wobble()


func _apply_drag_wobble() -> void:
	if _drag_sprites.size() != _drag_cards.size():
		return
	var fan := _tableau_up_fan_base()
	var grab := _drag_pos + _drag_offset
	var lift := _card_size * 0.2
	var wobble := Settings.shake_card
	for i in _drag_sprites.size():
		var sprite := _drag_sprites[i]
		if not is_instance_valid(sprite):
			continue
		var lag := Vector2.ZERO
		if wobble and i < _drag_lags.size():
			lag = _drag_lags[i]
		sprite.position = _drag_pos + lag + Vector2(0, fan * i) - lift
		if wobble:
			sprite.pivot_offset = grab - sprite.position
			sprite.rotation_degrees = _drag_angles[i] if i < _drag_angles.size() else 0.0
		else:
			sprite.pivot_offset = sprite.size * 0.5
			sprite.rotation_degrees = 0.0


func _add_card_sprite(card: PlayingCard, pos: Vector2, lifted: bool = false) -> TextureRect:
	var show_front := card.face_up and not _hide_tableau_faces and not _flip_hide_ids.has(card.id)
	var frame_name := card.front_frame() if show_front else "bg%d.png" % Settings.card_back
	var sprite := _add_sprite(AtlasDB.frame("cards", frame_name), pos, lifted)
	sprite.set_meta("card_id", card.id)
	sprite.set_meta("face_up", show_front)
	if Settings.shake_card:
		sprite.rotation_degrees = _card_shake_degrees(card.id)
	return sprite


func _add_sprite(texture: Texture2D, pos: Vector2, lifted: bool, is_card: bool = true) -> TextureRect:
	var rect := TextureRect.new()
	rect.texture = texture
	rect.position = pos
	var scale := 1.4 if lifted else 1.0
	rect.size = _card_size * scale
	if lifted:
		rect.position = pos - _card_size * ((scale - 1.0) * 0.5)
	rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	rect.stretch_mode = TextureRect.STRETCH_SCALE
	rect.mouse_filter = MOUSE_FILTER_IGNORE
	rect.pivot_offset = rect.size * 0.5
	if is_card:
		rect.set_meta("card", true)
	_board.add_child(rect)
	return rect


func _on_board_input(event: InputEvent) -> void:
	if _paused or _bonus_layer.visible or _busy:
		return
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed:
			_on_press(event.position)
		else:
			_on_release(event.position)
	elif event is InputEventMouseMotion and _dragging:
		_drag_pos = event.position - _drag_offset
		_apply_drag_wobble()


func _unhandled_input(event: InputEvent) -> void:
	if _bonus_layer.visible:
		if _bonus_finished and event is InputEventMouseButton and event.pressed:
			exited.emit()
		return
	if event.is_action_pressed("ui_cancel"):
		_toggle_pause()
	elif event is InputEventKey and event.pressed and not event.echo and not _busy:
		if event.keycode == KEY_SPACE:
			_click_stock()
		elif event.keycode == KEY_Z and event.ctrl_pressed and event.shift_pressed:
			_redo()
		elif event.keycode == KEY_Z and event.ctrl_pressed:
			_undo()
		elif event.keycode == KEY_Y and event.ctrl_pressed:
			_redo()


func _on_press(pos: Vector2) -> void:
	if _hit_rect(pos, _stock_pos):
		_click_stock()
		return
	var hit := _hit_card(pos)
	if hit.is_empty():
		return
	var key := str(hit)
	var now := Time.get_ticks_msec()
	if key == _last_click_key and now - _last_click_ms < 280:
		_try_double_click(hit)
		_last_click_key = ""
		return
	_last_click_key = key
	_last_click_ms = now

	if hit.get("kind") == "tableau_down":
		if state.flip_tableau(int(hit["col"])):
			_after_action({"tableau_flips": [int(hit["col"])]})
		return
	_begin_drag(hit, pos)


func _on_release(pos: Vector2) -> void:
	if not _dragging:
		return
	var pending := _tableau_hidden_tops()
	var waste_before := state.waste.size()
	var dropped := _try_drop(pos)
	_dragging = false
	_drag_cards.clear()
	_drag_source = DragSource.NONE
	_clear_drag_wobble()
	if dropped:
		_sfx_drop.play()
		var anim := {"tableau_flips": _tableau_flips_since(pending)}
		if state.waste.size() < waste_before:
			anim["waste_expand_from"] = waste_before
		_after_action(anim)
	else:
		_refresh()


func _click_stock() -> void:
	var recycling := state.stock.is_empty()
	var waste_before := state.waste.size()
	var recycle_ids: Array[int] = []
	if recycling:
		for card in state.waste:
			recycle_ids.append(card.id)
	if state.draw_from_stock():
		if recycling:
			Settings.store_game(state)
			_busy = true
			_animate_recycle(recycle_ids)
		else:
			_after_action({"waste_from": waste_before})


func _undo() -> void:
	if state.undo():
		_after_action()


func _redo() -> void:
	if state.redo():
		_after_action()


func _begin_drag(hit: Dictionary, pos: Vector2) -> void:
	_drag_cards.clear()
	match str(hit.get("kind")):
		"waste":
			if state.waste.is_empty():
				return
			_drag_source = DragSource.WASTE
			_drag_cards.append(state.waste.back())
			_drag_pos = _waste_top_pos()
		"foundation":
			var found := int(hit["index"])
			if state.foundations[found].is_empty():
				return
			_drag_source = DragSource.FOUNDATION
			_drag_index = found
			_drag_cards.append(state.foundations[found].back())
			_drag_pos = _foundation_pos[found]
		"tableau_up":
			var col := int(hit["col"])
			var index := int(hit["index"])
			_drag_source = DragSource.TABLEAU
			_drag_col = col
			_drag_index = index
			for i in range(index, state.tableaus[col]["up"].size()):
				_drag_cards.append(state.tableaus[col]["up"][i])
			_drag_pos = _tableau_card_pos(col, index)
		_:
			return
	_dragging = true
	_drag_offset = pos - _drag_pos
	_reset_drag_wobble()
	_sfx_flip.play()
	_refresh()


func _try_drop(pos: Vector2) -> bool:
	for i in 4:
		if _hit_rect(pos, _foundation_pos[i]) or _hit_rect(_drag_pos, _foundation_pos[i]):
			if _drag_cards.size() != 1:
				continue
			match _drag_source:
				DragSource.WASTE:
					if state.move_waste_to_foundation(i):
						return true
				DragSource.TABLEAU:
					if state.move_tableau_to_foundation(_drag_col, i):
						return true
	for col in 7:
		if _hit_tableau(pos, col) or _hit_tableau(_drag_pos + _card_size * 0.5, col):
			match _drag_source:
				DragSource.WASTE:
					if state.move_waste_to_tableau(col):
						return true
				DragSource.FOUNDATION:
					if state.move_foundation_to_tableau(_drag_index, col):
						return true
				DragSource.TABLEAU:
					if state.move_tableau_to_tableau(_drag_col, _drag_index, col):
						return true
	return false


func _try_double_click(hit: Dictionary) -> void:
	var pending := _tableau_hidden_tops()
	var waste_before := state.waste.size()
	var moved := false
	match str(hit.get("kind")):
		"waste":
			moved = state.try_auto_foundation_from_waste()
		"tableau_up":
			if int(hit["index"]) == state.tableaus[int(hit["col"])]["up"].size() - 1:
				moved = state.try_auto_foundation_from_tableau(int(hit["col"]))
	if moved:
		_sfx_drop.play()
		var anim := {"tableau_flips": _tableau_flips_since(pending)}
		if state.waste.size() < waste_before:
			anim["waste_expand_from"] = waste_before
		_after_action(anim)


func _hit_card(pos: Vector2) -> Dictionary:
	for col in range(6, -1, -1):
		var down: Array = state.tableaus[col]["down"]
		var up: Array = state.tableaus[col]["up"]
		for i in range(up.size() - 1, -1, -1):
			if _hit_rect(pos, _tableau_card_pos(col, i)):
				return {"kind": "tableau_up", "col": col, "index": i}
		if up.is_empty() and not down.is_empty():
			var top_pos := _tableau_pos[col] + Vector2(0, _tableau_down_fan() * (down.size() - 1))
			if _hit_rect(pos, top_pos):
				return {"kind": "tableau_down", "col": col}
	if not state.waste.is_empty() and _hit_rect(pos, _waste_top_pos()):
		return {"kind": "waste"}
	for i in 4:
		if not state.foundations[i].is_empty() and _hit_rect(pos, _foundation_pos[i]):
			return {"kind": "foundation", "index": i}
	return {}


func _tableau_card_pos(col: int, up_index: int) -> Vector2:
	var down_count: int = state.tableaus[col]["down"].size()
	var fan := float(state.tableau_fan_offset(col)) * (_card_size.y / 156.0)
	return _tableau_pos[col] + Vector2(0, _tableau_down_fan() * down_count + fan * up_index)


func _waste_fan_start() -> int:
	return _waste_fan_start_for(state.waste.size())


func _waste_fan_start_for(count: int) -> int:
	if state.draw_count <= 1 or count <= 0:
		return count
	return maxi(count - state.draw_count, 0)


func _waste_card_pos(index: int) -> Vector2:
	return _waste_card_pos_for(index, state.waste.size())


func _waste_card_pos_for(index: int, count: int) -> Vector2:
	var fan_start := _waste_fan_start_for(count)
	if index < fan_start:
		return _waste_pos
	return _waste_pos + Vector2(_waste_fan() * float(index - fan_start), 0)


func _waste_top_pos() -> Vector2:
	if state.waste.is_empty():
		return _waste_pos
	return _waste_card_pos(state.waste.size() - 1)


func _hit_rect(pos: Vector2, origin: Vector2) -> bool:
	return Rect2(origin, _card_size).has_point(pos)


func _hit_tableau(pos: Vector2, col: int) -> bool:
	var down: Array = state.tableaus[col]["down"]
	var up: Array = state.tableaus[col]["up"]
	if up.is_empty() and down.is_empty():
		return _hit_rect(pos, _tableau_pos[col])
	var last_pos: Vector2
	if up.is_empty():
		last_pos = _tableau_pos[col] + Vector2(0, _tableau_down_fan() * max(down.size() - 1, 0))
	else:
		last_pos = _tableau_card_pos(col, up.size() - 1)
	return Rect2(_tableau_pos[col], Vector2(_card_size.x, last_pos.y + _card_size.y - _tableau_pos[col].y)).has_point(pos)


func _after_action(anim: Dictionary = {}) -> void:
	Settings.store_game(state)
	_flip_hide_ids.clear()
	if anim.has("waste_from"):
		for i in range(int(anim["waste_from"]), state.waste.size()):
			_flip_hide_ids[state.waste[i].id] = true
	var flip_cols: Array = anim.get("tableau_flips", [])
	for col in flip_cols:
		var up: Array = state.tableaus[int(col)]["up"]
		if not up.is_empty():
			_flip_hide_ids[up.back().id] = true
	_refresh()
	if anim.has("waste_from"):
		_busy = true
		_animate_waste_flips(int(anim["waste_from"]))
	elif anim.has("waste_expand_from"):
		_animate_waste_expand(int(anim["waste_expand_from"]))
	if not flip_cols.is_empty():
		_busy = true
		_animate_tableau_flips(flip_cols)
	elif not anim.has("waste_from") and not anim.has("waste_expand_from"):
		_maybe_start_auto_collect()


func _tableau_hidden_tops() -> Array[int]:
	var ids: Array[int] = []
	for col in 7:
		var down: Array = state.tableaus[col]["down"]
		if down.is_empty():
			ids.append(-1)
		else:
			var card: PlayingCard = down.back()
			ids.append(card.id)
	return ids


func _tableau_flips_since(before: Array[int]) -> Array[int]:
	var cols: Array[int] = []
	for col in 7:
		if col >= before.size() or before[col] < 0:
			continue
		var up: Array = state.tableaus[col]["up"]
		if up.is_empty():
			continue
		var top: PlayingCard = up.back()
		if top.face_up and top.id == before[col]:
			cols.append(col)
	return cols


func _sprite_for_card(card_id: int) -> TextureRect:
	for child in _board.get_children():
		if child.is_queued_for_deletion():
			continue
		if child.has_meta("card_id") and int(child.get_meta("card_id")) == card_id:
			return child
	return null


func _card_back_texture() -> Texture2D:
	return AtlasDB.frame("cards", "bg%d.png" % Settings.card_back)


func _card_shake_degrees(card_id: int) -> float:
	return float((card_id % 11) - 5)


func _reset_drag_wobble() -> void:
	_drag_vel = Vector2.ZERO
	_drag_sample = _drag_pos
	_drag_angles.clear()
	_drag_ang_vels.clear()
	_drag_lags.clear()
	_drag_lag_vels.clear()
	for _i in _drag_cards.size():
		_drag_angles.append(0.0)
		_drag_ang_vels.append(0.0)
		_drag_lags.append(Vector2.ZERO)
		_drag_lag_vels.append(Vector2.ZERO)


func _clear_drag_wobble() -> void:
	_drag_vel = Vector2.ZERO
	_drag_angles.clear()
	_drag_ang_vels.clear()
	_drag_lags.clear()
	_drag_lag_vels.clear()
	_drag_sprites.clear()


func _step_drag_wobble(delta: float) -> void:
	if delta <= 0.0 or _drag_cards.is_empty():
		return
	if _drag_angles.size() != _drag_cards.size():
		_reset_drag_wobble()
	var raw_vel := (_drag_pos - _drag_sample) / delta
	_drag_sample = _drag_pos
	_drag_vel = _drag_vel.lerp(raw_vel, 1.0 - exp(-16.0 * delta))
	var held_target := clampf(-_drag_vel.x * DRAG_WOBBLE_VEL_GAIN, -DRAG_WOBBLE_MAX, DRAG_WOBBLE_MAX)
	var remain := delta
	while remain > 0.0:
		var step := minf(remain, 1.0 / 60.0)
		_integrate_drag_wobble(step, held_target)
		remain -= step


func _integrate_drag_wobble(delta: float, held_target: float) -> void:
	for i in _drag_cards.size():
		var target := held_target
		var stiffness := DRAG_WOBBLE_STIFFNESS
		var damping := DRAG_WOBBLE_DAMPING
		if i > 0:
			target = _drag_angles[i - 1] + held_target * 0.12
			stiffness *= 0.78
			damping *= 0.88
		var ang_acc := (target - _drag_angles[i]) * stiffness - _drag_ang_vels[i] * damping
		_drag_ang_vels[i] = clampf(_drag_ang_vels[i] + ang_acc * delta, -220.0, 220.0)
		_drag_angles[i] = clampf(_drag_angles[i] + _drag_ang_vels[i] * delta, -DRAG_WOBBLE_MAX * 1.15, DRAG_WOBBLE_MAX * 1.15)

		var lag_limit := 3.5 + 2.0 * float(i)
		var lag_target := Vector2.ZERO
		if i > 0:
			lag_target = _drag_lags[i - 1] + Vector2(-_drag_vel.x, -_drag_vel.y * 0.25) * (0.0032 + 0.0014 * float(i))
			lag_target = lag_target.limit_length(lag_limit)
		var lag_acc := (lag_target - _drag_lags[i]) * DRAG_LAG_STIFFNESS - _drag_lag_vels[i] * DRAG_LAG_DAMPING
		_drag_lag_vels[i] += lag_acc * delta
		_drag_lag_vels[i] = _drag_lag_vels[i].limit_length(240.0)
		_drag_lags[i] = (_drag_lags[i] + _drag_lag_vels[i] * delta).limit_length(lag_limit)


func _set_flip_angle(angle: float, material: ShaderMaterial) -> void:
	if material:
		material.set_shader_parameter("y_angle", angle)


func _prepare_flip_material(node: Control) -> ShaderMaterial:
	var material := ShaderMaterial.new()
	material.shader = FLIP_SHADER
	material.set_shader_parameter("rect_size", node.size)
	material.set_shader_parameter("y_angle", 0.0)
	node.material = material
	node.pivot_offset = node.size * 0.5
	return material


func _finish_flip_visual(node: Control, card_id: int = -1) -> void:
	if not is_instance_valid(node):
		return
	node.material = null
	node.scale = Vector2.ONE
	if Settings.shake_card and card_id >= 0:
		node.rotation_degrees = _card_shake_degrees(card_id)


func _flip_node(node: Control, from_tex: Texture2D, to_tex: Texture2D, duration: float, zoom: bool, card_id: int = -1, on_midpoint: Callable = Callable(), reverse: bool = false) -> void:
	if node == null or not is_instance_valid(node):
		return
	if node is TextureRect:
		(node as TextureRect).texture = from_tex
	elif node is TextureButton:
		(node as TextureButton).texture_normal = from_tex
	var material := _prepare_flip_material(node)
	var half := duration * 0.5
	var first_to := -PI * 0.5 if reverse else PI * 0.5
	var second_from := PI * 0.5 if reverse else -PI * 0.5
	var tween := create_tween()
	tween.set_parallel(true)
	tween.tween_method(_set_flip_angle.bind(material), 0.0, first_to, half).set_trans(Tween.TRANS_SINE)
	if zoom:
		tween.tween_property(node, "scale", Vector2(FLIP_SCALE, FLIP_SCALE), duration * 0.25)
	tween.chain().tween_callback(func():
		if not is_instance_valid(node):
			return
		if node is TextureRect:
			(node as TextureRect).texture = to_tex
		elif node is TextureButton:
			(node as TextureButton).texture_normal = to_tex
		material.set_shader_parameter("y_angle", second_from)
		if on_midpoint.is_valid():
			on_midpoint.call()
	)
	tween.set_parallel(true)
	tween.tween_method(_set_flip_angle.bind(material), second_from, 0.0, half).set_trans(Tween.TRANS_SINE)
	if zoom:
		tween.tween_property(node, "scale", Vector2.ONE, duration * 0.25)
	tween.chain().tween_callback(_finish_flip_visual.bind(node, card_id))
	await tween.finished


func _animate_waste_flips(waste_from: int) -> void:
	_busy = true
	_gather_waste_stack(waste_from)
	var drawn := state.waste.size() - waste_from
	var cards: Array[PlayingCard] = []
	var sprites: Array[TextureRect] = []
	for i in drawn:
		var card: PlayingCard = state.waste[waste_from + i]
		var sprite := _sprite_for_card(card.id)
		cards.append(card)
		sprites.append(sprite)
		if sprite:
			sprite.texture = _card_back_texture()
			sprite.position = _stock_pos
			sprite.z_index = 40 + (drawn - 1 - i)
			sprite.rotation_degrees = _card_shake_degrees(card.id) if Settings.shake_card else 0.0
	for i in drawn:
		_run_waste_card_flip(sprites[i], cards[i], i)
	var wait: float = FLIP_DELAY * float(maxi(drawn - 1, 0)) + FLIP_DURATION
	if drawn > 1 and state.draw_count > 1:
		wait += 0.5
	await get_tree().create_timer(wait).timeout
	_finish_busy_refresh()


func _gather_waste_stack(waste_from: int) -> void:
	if state.draw_count <= 1 or waste_from <= 0:
		return
	var shown := mini(state.draw_count, waste_from)
	var start := waste_from - shown
	for i in range(start, waste_from):
		var sprite := _sprite_for_card(state.waste[i].id)
		if sprite == null:
			continue
		sprite.position = _waste_pos + Vector2(_waste_fan() * float(i - start), 0)
		sprite.z_index = 10 + i
		var gather := create_tween()
		gather.tween_property(sprite, "position", _waste_pos, 0.2).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)


func _run_waste_card_flip(sprite: TextureRect, card: PlayingCard, index: int) -> void:
	if sprite == null:
		return
	if index > 0:
		await get_tree().create_timer(FLIP_DELAY * index).timeout
	if not is_instance_valid(sprite):
		return
	# First half keeps deal order: the earlier card stays above the later ones.
	sprite.z_index = 58 - index
	get_tree().create_timer(FLIP_DURATION * 0.5).timeout.connect(func():
		if is_instance_valid(_sfx_flip):
			_sfx_flip.play()
	)
	var move := create_tween()
	move.tween_property(sprite, "position", _waste_pos, FLIP_DURATION).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	await _flip_node(sprite, _card_back_texture(), AtlasDB.frame("cards", card.front_frame()), FLIP_DURATION, true, card.id, func():
		if is_instance_valid(sprite):
			sprite.z_index = 70 + index
	)
	if state.draw_count > 1 and index < state.waste.size():
		var waste_index := state.waste.find(card)
		if waste_index >= _waste_fan_start():
			await get_tree().create_timer(max(0.0, 0.3 - FLIP_DURATION * 0.25 * index)).timeout
			if is_instance_valid(sprite):
				var fan := create_tween()
				fan.tween_property(sprite, "position", _waste_card_pos(waste_index), 0.2)


func _animate_tableau_flips(cols: Array) -> void:
	_busy = true
	for i in cols.size():
		var col := int(cols[i])
		var up: Array = state.tableaus[col]["up"]
		if up.is_empty():
			continue
		var card: PlayingCard = up.back()
		var sprite := _sprite_for_card(card.id)
		if sprite:
			sprite.texture = _card_back_texture()
			sprite.z_index = 30
		_run_tableau_flip(sprite, card, 0.1 * i if cols.size() > 1 else 0.0)
	var wait: float = TABLEAU_FLIP_DURATION + (0.1 * float(maxi(cols.size() - 1, 0))) + 0.04
	await get_tree().create_timer(wait).timeout
	_hide_tableau_faces = false
	_finish_busy_refresh()


func _run_tableau_flip(sprite: TextureRect, card: PlayingCard, delay: float) -> void:
	if delay > 0.0:
		await get_tree().create_timer(delay).timeout
	if sprite == null or not is_instance_valid(sprite):
		return
	_sfx_flip.play()
	await _flip_node(sprite, _card_back_texture(), AtlasDB.frame("cards", card.front_frame()), TABLEAU_FLIP_DURATION, true, card.id)


func _animate_waste_expand(waste_before: int) -> void:
	if state.draw_count <= 1 or waste_before <= state.draw_count or state.waste.size() < state.draw_count:
		return
	_busy = true
	var moving := false
	for i in state.waste.size():
		var sprite := _sprite_for_card(state.waste[i].id)
		if sprite == null:
			continue
		var from_pos := _waste_card_pos_for(i, waste_before)
		var to_pos := _waste_card_pos(i)
		sprite.position = from_pos
		if from_pos.is_equal_approx(to_pos):
			continue
		moving = true
		sprite.z_index = 20 + i
		var tween := create_tween()
		tween.tween_property(sprite, "position", to_pos, WASTE_EXPAND_DURATION).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	if moving:
		await get_tree().create_timer(WASTE_EXPAND_DURATION + 0.02).timeout
	_finish_busy_refresh()


func _card_by_id(card_id: int) -> PlayingCard:
	for card in state.stock:
		if card.id == card_id:
			return card
	for card in state.waste:
		if card.id == card_id:
			return card
	return null


func _animate_recycle(card_ids: Array[int]) -> void:
	_busy = true
	var sprites: Array[TextureRect] = []
	var count := card_ids.size()
	for i in count:
		var card_id := card_ids[i]
		var sprite := _sprite_for_card(card_id)
		var card := _card_by_id(card_id)
		if sprite == null and card:
			sprite = _add_sprite(AtlasDB.frame("cards", card.front_frame()), _waste_card_pos_for(i, count), false)
			sprite.set_meta("card_id", card.id)
			sprite.set_meta("face_up", true)
		if sprite:
			sprites.append(sprite)
			sprite.texture = AtlasDB.frame("cards", card.front_frame()) if card else sprite.texture
			sprite.rotation_degrees = 0.0
			sprite.z_index = 30 + i
			sprite.move_to_front()
	for sprite in sprites:
		var gather := create_tween()
		gather.tween_property(sprite, "position", _waste_pos, 0.2).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	await get_tree().create_timer(0.22).timeout
	for i in sprites.size():
		_run_recycle_card(sprites[sprites.size() - 1 - i], i)
	await get_tree().create_timer(FLIP_BACK_DELAY * max(sprites.size() - 1, 0) + FLIP_DURATION + 0.05).timeout
	_finish_busy_refresh()


func _run_recycle_card(sprite: TextureRect, index: int) -> void:
	if index > 0:
		await get_tree().create_timer(FLIP_BACK_DELAY * index).timeout
	if sprite == null or not is_instance_valid(sprite):
		return
	# First half keeps return order: the card that left earlier stays above later ones.
	sprite.z_index = 80 - index
	sprite.rotation_degrees = 0.0
	var move := create_tween()
	move.tween_property(sprite, "position", _stock_pos, FLIP_DURATION).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN_OUT)
	var front := sprite.texture
	var card_id := int(sprite.get_meta("card_id")) if sprite.has_meta("card_id") else -1
	await _flip_node(sprite, front, _card_back_texture(), FLIP_DURATION, true, card_id, func():
		if is_instance_valid(sprite):
			sprite.z_index = 100 + index
			sprite.move_to_front()
		if is_instance_valid(_sfx_flip):
			_sfx_flip.play()
	, true)


func _finish_busy_refresh() -> void:
	_busy = false
	_refresh_after_busy = false
	_flip_hide_ids.clear()
	_hide_tableau_faces = false
	_refresh()
	_maybe_start_auto_collect()


func _maybe_start_auto_collect() -> void:
	if _busy or _paused or _bonus_layer.visible or state.is_won():
		return
	if state.can_auto_collect():
		_play_auto_collect()


func _begin_auto_collect_flight(sprite: TextureRect, fly_z: int) -> void:
	if sprite == null or not is_instance_valid(sprite):
		return
	# Raise only when this card starts moving so waiting cards keep tableau order.
	sprite.z_index = fly_z
	sprite.rotation_degrees = 0.0
	sprite.move_to_front()
	if is_instance_valid(_sfx_drop):
		_sfx_drop.play()


func _play_auto_collect() -> void:
	_busy = true
	var moves: Array = state.preview_auto_collect_moves()
	var last_end := 0.0
	for i in moves.size():
		var move: Dictionary = moves[i]
		var sprite := _sprite_for_card(int(move["card_id"]))
		var delay := 0.3 + 0.2 * float(i)
		var dest: Vector2 = _foundation_pos[int(move["found"])]
		last_end = delay + 1.0
		if sprite == null:
			continue
		var tween := create_tween()
		tween.tween_interval(delay)
		tween.tween_callback(_begin_auto_collect_flight.bind(sprite, 80 + i))
		tween.tween_property(sprite, "position", dest, 1.0).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	await get_tree().create_timer(last_end + 0.05).timeout
	state.finish_auto_collect()
	Settings.store_game(state)
	_busy = false
	_refresh()


func _toggle_pause() -> void:
	if _bonus_layer.visible or _pause_animating or _busy:
		return
	if _paused:
		_hide_pause()
	else:
		_show_pause()


func _show_pause() -> void:
	_paused = true
	_pause_animating = true
	Settings.store_game(state)
	_pause_layer.visible = true
	_pause_layer.modulate.a = 0.0
	_shift_pause_bar(90.0)
	var tween := create_tween()
	tween.set_parallel(true)
	tween.tween_property(_pause_layer, "modulate:a", 1.0, 0.5)
	for i in _pause_slide_nodes.size():
		var node := _pause_slide_nodes[i]
		var rest := _pause_rest_offsets[i]
		tween.tween_property(node, "offset_top", rest.x, 0.5)
		tween.tween_property(node, "offset_bottom", rest.y, 0.5)
	tween.chain().tween_callback(func(): _pause_animating = false)


func _hide_pause(after: Callable = Callable()) -> void:
	_pause_animating = true
	var tween := create_tween()
	tween.set_parallel(true)
	tween.tween_property(_pause_layer, "modulate:a", 0.0, 0.5)
	for node in _pause_slide_nodes:
		tween.tween_property(node, "offset_top", node.offset_top + 90.0, 0.5)
		tween.tween_property(node, "offset_bottom", node.offset_bottom + 90.0, 0.5)
	tween.chain().tween_callback(func():
		_restore_pause_bar()
		_pause_layer.visible = false
		_pause_layer.modulate.a = 1.0
		_paused = false
		_pause_animating = false
		if after.is_valid():
			after.call()
	)


func _shift_pause_bar(dy: float) -> void:
	for i in _pause_slide_nodes.size():
		var node := _pause_slide_nodes[i]
		var rest := _pause_rest_offsets[i]
		node.offset_top = rest.x + dy
		node.offset_bottom = rest.y + dy


func _restore_pause_bar() -> void:
	_shift_pause_bar(0.0)


func _restart_from_pause() -> void:
	if _pause_animating:
		return
	_hide_pause(restart_current_game)


func _exit_from_pause() -> void:
	if _pause_animating:
		return
	_hide_pause(_leave_to_home)


func _leave_to_home() -> void:
	Settings.clear_saved_game()
	exited.emit()


func _play_deal_animation() -> void:
	_busy = true
	var cards: Array[Control] = []
	for child in _board.get_children():
		if child.has_meta("card_id"):
			cards.append(child)
	for i in cards.size():
		var node: Control = cards[i]
		var target := node.position
		node.position = Vector2(-_card_size.x - 40.0, target.y)
		var tween := create_tween()
		tween.tween_interval(0.035 * i)
		tween.tween_callback(func():
			if is_instance_valid(_sfx_drop):
				_sfx_drop.play()
		)
		tween.tween_property(node, "position", target, 0.28).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	await get_tree().create_timer(0.035 * cards.size() + 0.32).timeout
	if Settings.auto_flip:
		await get_tree().create_timer(0.2).timeout
		_animate_tableau_flips([0, 1, 2, 3, 4, 5, 6])
	else:
		_hide_tableau_faces = false
		_finish_busy_refresh()


func _show_bonus() -> void:
	_bonus_points = 0
	_bonus_revealed = false
	_bonus_choice = -1
	_bonus_busy = true
	_bonus_finished = false
	_bonus_buttons.clear()
	for child in _bonus_layer.get_children():
		child.queue_free()
	var preview := [10, 50, 100, 500] if state.draw_count == 1 else [20, 100, 200, 1000]
	var card_size := Vector2(140, 180)
	for i in 4:
		var card := TextureButton.new()
		card.texture_normal = AtlasDB.frame("bonus", "bonus_bg.png")
		card.ignore_texture_size = true
		card.stretch_mode = TextureButton.STRETCH_KEEP_ASPECT_CENTERED
		card.size = card_size
		card.pivot_offset = card_size * 0.5
		card.position = Vector2(-size.x * 0.5, size.y * 0.5 - card_size.y * 0.5)
		card.set_meta("preview", preview[i])
		card.set_meta("face_up", false)
		card.mouse_filter = Control.MOUSE_FILTER_IGNORE
		card.z_index = 2
		if Settings.shake_card:
			card.rotation_degrees = float((randi() % 11) - 5)
		_bonus_layer.add_child(card)
		_bonus_buttons.append(card)
	_bonus_layer.visible = true
	_spawn_fireworks()
	Settings.clear_saved_game()
	_play_bonus_intro()


func _play_bonus_intro() -> void:
	var card_size := Vector2(140, 180)
	var interval := size.x / 5.0
	var rest_y := size.y * 0.5 - card_size.y * 0.5
	var center := Vector2(size.x * 0.5 - card_size.x * 0.5, rest_y)
	for i in 4:
		var card := _bonus_buttons[i]
		var dest := Vector2((i + 1) * interval - card_size.x * 0.5, rest_y)
		var tween := create_tween()
		tween.tween_property(card, "position", dest, 1.0).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	await get_tree().create_timer(1.05).timeout
	_sfx_flip.play()
	for card in _bonus_buttons:
		_flip_bonus_card(card, true)
	await get_tree().create_timer(2.25).timeout
	_sfx_flip.play()
	for card in _bonus_buttons:
		_flip_bonus_card(card, false)
	await get_tree().create_timer(0.25).timeout
	for card in _bonus_buttons:
		var tween := create_tween()
		tween.tween_property(card, "position", center, 0.5).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN_OUT)
	await get_tree().create_timer(0.55).timeout
	if Settings.shake_card:
		for card in _bonus_buttons:
			card.rotation_degrees = float((randi() % 11) - 5)
	await get_tree().create_timer(0.5).timeout
	for _n in 5:
		for i in 4:
			var card := _bonus_buttons[i]
			var magic := Vector2(card_size.x * (1.0 if i % 2 == 0 else -1.0), 0.0)
			var tween := create_tween()
			tween.tween_property(card, "position", center + magic, 0.1)
			tween.tween_property(card, "position", center, 0.1)
		await get_tree().create_timer(0.22).timeout
	for i in 4:
		var dest := Vector2((i + 1) * interval - card_size.x * 0.5, rest_y)
		var tween := create_tween()
		tween.tween_property(_bonus_buttons[i], "position", dest, 0.5).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN_OUT)
	await get_tree().create_timer(0.55).timeout
	_bonus_points = Settings.roll_bonus_points()
	_bonus_busy = false


func _flip_bonus_card(card: TextureButton, face_up: bool) -> void:
	if card == null:
		return
	var from_tex: Texture2D = card.texture_normal
	var to_tex := AtlasDB.frame("bonus", "bonus_%d.png" % int(card.get_meta("preview"))) if face_up else AtlasDB.frame("bonus", "bonus_bg.png")
	card.set_meta("face_up", face_up)
	await _flip_node(card, from_tex, to_tex, TABLEAU_FLIP_DURATION, true)


func _on_bonus_input(event: InputEvent) -> void:
	if not (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT):
		return
	if _bonus_finished:
		exited.emit()
		return
	if _bonus_busy or _bonus_revealed:
		return
	for i in _bonus_buttons.size():
		if Rect2(_bonus_buttons[i].position, _bonus_buttons[i].size).has_point(event.position):
			_pick_bonus(i)
			return


func _pick_bonus(index: int) -> void:
	if _bonus_busy or _bonus_revealed:
		return
	_bonus_revealed = true
	_bonus_busy = true
	_bonus_choice = index
	_sfx_flip.play()
	var card := _bonus_buttons[index]
	card.set_meta("preview", _bonus_points)
	for i in _bonus_buttons.size():
		if i != index:
			_bonus_buttons[i].modulate = Color(1, 1, 1, 0.35)
	Settings.add_score(_bonus_points)
	await _flip_bonus_card(card, true)
	_bonus_busy = false
	_bonus_finished = true


func _spawn_fireworks() -> void:
	var texture := load("res://assets/particles/fire.png") as Texture2D
	for i in 12:
		var delay := 0.0 if i == 0 else 0.78 * float(i) + randf() * 0.28
		_burst_firework(texture, delay)


func _burst_firework(texture: Texture2D, delay: float) -> void:
	if not is_instance_valid(_bonus_layer) or not _bonus_layer.visible:
		return
	var colors := [
		Color8(255, 6, 6),
		Color8(241, 222, 88),
		Color8(149, 245, 107),
		Color8(254, 235, 67),
		Color8(114, 207, 198),
		Color8(240, 81, 217),
		Color8(33, 227, 215),
		Color8(255, 128, 64),
	]
	var origin := Vector2(randf_range(size.x * 0.12, size.x * 0.88), randf_range(size.y * 0.10, size.y * 0.42))
	var color: Color = colors[randi() % colors.size()]
	if delay <= 0.0:
		_sfx_fire.play()
	else:
		get_tree().create_timer(delay).timeout.connect(func() -> void:
			if is_instance_valid(_sfx_fire) and _bonus_layer.visible:
				_sfx_fire.play()
		)
	for _n in 46:
		var spark := TextureRect.new()
		spark.texture = texture
		spark.mouse_filter = Control.MOUSE_FILTER_IGNORE
		spark.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		spark.stretch_mode = TextureRect.STRETCH_SCALE
		var spark_size := randf_range(12.0, 24.0)
		spark.size = Vector2(spark_size, spark_size)
		spark.pivot_offset = spark.size * 0.5
		spark.position = origin - spark.size * 0.5
		spark.modulate = Color(color.r, color.g, color.b, 0.0)
		spark.z_index = 0
		_bonus_layer.add_child(spark)
		var angle := randf() * TAU
		var distance := randf_range(42.0, 138.0)
		var dest := spark.position + Vector2(cos(angle), sin(angle)) * distance + Vector2(0.0, randf_range(24.0, 84.0))
		var life := randf_range(7.2, 10.0)
		var tween := create_tween()
		tween.tween_interval(delay)
		tween.tween_callback(func() -> void:
			if is_instance_valid(spark):
				spark.modulate = color
		)
		tween.set_parallel(true)
		tween.tween_property(spark, "position", dest, life).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_OUT)
		tween.tween_property(spark, "modulate:a", 0.0, life * 0.34).set_delay(life * 0.66)
		tween.chain().tween_callback(spark.queue_free)
