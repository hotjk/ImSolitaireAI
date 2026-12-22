extends Node

const SAVE_PATH := "user://im_solitaire.json"
const SCENE_UNLOCK := [0, 100, 1000, 10000]

var draw_count: int = 3
var start_animation: bool = false
var auto_flip: bool = true
var shake_card: bool = true
var score: int = 0
var scene_index: int = 0
var card_back: int = 0
var has_saved_game: bool = false
var saved_game: Dictionary = {}


func _ready() -> void:
	load_all()


func load_all() -> void:
	if not FileAccess.file_exists(SAVE_PATH):
		return
	var file := FileAccess.open(SAVE_PATH, FileAccess.READ)
	if file == null:
		return
	var parsed: Variant = JSON.parse_string(file.get_as_text())
	if typeof(parsed) != TYPE_DICTIONARY:
		return
	var data: Dictionary = parsed
	draw_count = 1 if int(data.get("draw_count", 3)) == 1 else 3
	start_animation = bool(data.get("start_animation", false))
	auto_flip = bool(data.get("auto_flip", true))
	shake_card = bool(data.get("shake_card", true))
	score = int(data.get("score", 0))
	scene_index = clampi(int(data.get("scene_index", 0)), 0, 3)
	card_back = clampi(int(data.get("card_back", 0)), 0, 3)
	saved_game = data.get("saved_game", {})
	has_saved_game = typeof(saved_game) == TYPE_DICTIONARY and not saved_game.is_empty()
	if not is_scene_unlocked(scene_index):
		scene_index = 0


func save_all() -> void:
	var data := {
		"draw_count": draw_count,
		"start_animation": start_animation,
		"auto_flip": auto_flip,
		"shake_card": shake_card,
		"score": score,
		"scene_index": scene_index,
		"card_back": card_back,
		"saved_game": saved_game if has_saved_game else {},
	}
	var file := FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if file:
		file.store_string(JSON.stringify(data, "\t"))


func is_scene_unlocked(index: int) -> bool:
	if index < 0 or index >= SCENE_UNLOCK.size():
		return false
	return score >= SCENE_UNLOCK[index]


func store_game(state: GameState) -> void:
	if state == null or state.is_won():
		clear_saved_game()
		return
	saved_game = state.to_dict()
	has_saved_game = true
	save_all()


func clear_saved_game() -> void:
	saved_game = {}
	has_saved_game = false
	save_all()


func add_score(points: int) -> void:
	score += points
	save_all()


func roll_bonus_points() -> int:
	var points := [10, 50, 100, 500] if draw_count == 1 else [20, 100, 200, 1000]
	var rates := [1, 2, 3, 10]
	var point: int = points[0]
	for i in range(3, -1, -1):
		if randi() % rates[i] == 0:
			point = points[i]
			break
	return point
