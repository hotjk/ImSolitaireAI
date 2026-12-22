extends Node

var _atlases: Dictionary = {}
var _textures: Dictionary = {}


func _ready() -> void:
	load_atlas("cards", "res://assets/atlases/cards/card-hd.json")
	load_atlas("home", "res://assets/atlases/home/home-hd.json")
	load_atlas("home_eng", "res://assets/atlases/home_eng/home_eng-hd.json")
	load_atlas("scene", "res://assets/atlases/scene/scene-hd.json")
	load_atlas("bonus", "res://assets/atlases/bonus/bonus-hd.json")


func load_atlas(atlas_id: String, json_path: String) -> void:
	var file := FileAccess.open(json_path, FileAccess.READ)
	if file == null:
		push_error("Missing atlas json: %s" % json_path)
		return
	var parsed: Variant = JSON.parse_string(file.get_as_text())
	if typeof(parsed) != TYPE_DICTIONARY:
		push_error("Invalid atlas json: %s" % json_path)
		return
	var data: Dictionary = parsed
	var texture_path := json_path.get_base_dir().path_join(str(data.get("texture", "")))
	var texture := load(texture_path) as Texture2D
	_atlases[atlas_id] = data
	_textures[atlas_id] = texture


func frame(atlas_id: String, frame_name: String) -> AtlasTexture:
	if not _atlases.has(atlas_id):
		return null
	var frames: Dictionary = _atlases[atlas_id].get("frames", {})
	if not frames.has(frame_name):
		push_warning("Missing frame %s in %s" % [frame_name, atlas_id])
		return null
	var info: Dictionary = frames[frame_name]
	var atlas := AtlasTexture.new()
	atlas.atlas = _textures[atlas_id]
	atlas.region = Rect2(float(info["x"]), float(info["y"]), float(info["w"]), float(info["h"]))
	atlas.filter_clip = true
	return atlas


func frame_size(atlas_id: String, frame_name: String) -> Vector2:
	var frames: Dictionary = _atlases.get(atlas_id, {}).get("frames", {})
	if not frames.has(frame_name):
		return Vector2(128, 156)
	var info: Dictionary = frames[frame_name]
	return Vector2(float(info.get("orig_w", info["w"])), float(info.get("orig_h", info["h"])))


func frame_meta(atlas_id: String, frame_name: String) -> Dictionary:
	var frames: Dictionary = _atlases.get(atlas_id, {}).get("frames", {})
	if not frames.has(frame_name):
		return {}
	return frames[frame_name]


func frame_region(atlas_id: String, region: Rect2) -> AtlasTexture:
	if not _textures.has(atlas_id):
		return null
	var atlas := AtlasTexture.new()
	atlas.atlas = _textures[atlas_id]
	atlas.region = region
	atlas.filter_clip = true
	return atlas


func home_atlas_id() -> String:
	return "home"
