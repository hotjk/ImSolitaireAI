extends Control

const HomeScene := preload("res://scenes/home.gd")
const GameScene := preload("res://scenes/game.gd")

var _current: Control


func _ready() -> void:
	set_anchors_preset(PRESET_FULL_RECT)
	if DebugLaunch.should_autostart():
		_start_debug_game()
		return
	show_home()


func show_home() -> void:
	_swap(HomeScene.new())
	_current.continued.connect(_continue_game)
	_current.started.connect(_start_game)


func _start_game(scene_index: int) -> void:
	Settings.scene_index = scene_index
	Settings.clear_saved_game()
	var game: Control = GameScene.new()
	_swap(game)
	game.exited.connect(show_home)
	game.start_new_game()


func _start_debug_game() -> void:
	Settings.scene_index = Settings.card_back
	var game: Control = GameScene.new()
	_swap(game)
	game.exited.connect(show_home)
	game.start_debug_game(DebugLaunch.scenario, DebugLaunch.seed_value)


func _continue_game() -> void:
	var game: Control = GameScene.new()
	_swap(game)
	game.exited.connect(show_home)
	game.continue_game()


func _swap(next: Control) -> void:
	if _current:
		_current.queue_free()
	_current = next
	_current.set_anchors_preset(PRESET_FULL_RECT)
	add_child(_current)
