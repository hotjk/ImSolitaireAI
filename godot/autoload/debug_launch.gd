extends Node

const SCENARIOS := {
	"faceup": "faceup",
	"open": "faceup",
	"all": "faceup",
	"last": "last",
	"lastcard": "last",
	"collect": "collect",
	"auto": "collect",
	"one": "one",
	"onecard": "one",
	"win": "win",
	"bonus": "win",
}

var scenario: String = ""
var seed_value: int = -1


func _ready() -> void:
	_parse()


func should_autostart() -> bool:
	return scenario != "" or seed_value >= 0


func _parse() -> void:
	scenario = ""
	seed_value = -1
	var params := _read_params()
	if params.has("debug"):
		scenario = str(SCENARIOS.get(str(params["debug"]).to_lower(), ""))
	if params.has("seed"):
		var raw := str(params["seed"])
		if raw.is_valid_int():
			seed_value = int(raw)


func _read_params() -> Dictionary:
	var params := {}
	if OS.has_feature("web"):
		_merge_query(params, str(JavaScriptBridge.eval("window.location.search", true)))
	for arg in OS.get_cmdline_args():
		_merge_arg(params, str(arg))
	for arg in OS.get_cmdline_user_args():
		_merge_arg(params, str(arg))
	return params


func _merge_query(params: Dictionary, search: String) -> void:
	var query := search.strip_edges()
	if query.begins_with("?"):
		query = query.substr(1)
	if query.is_empty() or query == "null":
		return
	for part in query.split("&", false):
		_merge_pair(params, part)


func _merge_arg(params: Dictionary, arg: String) -> void:
	var text := arg.strip_edges()
	if text.begins_with("--"):
		text = text.substr(2)
	if text.contains("="):
		_merge_pair(params, text)


func _merge_pair(params: Dictionary, pair: String) -> void:
	var pieces := pair.split("=", true, 1)
	if pieces.is_empty():
		return
	var key := pieces[0].uri_decode().strip_edges().to_lower()
	if key.is_empty():
		return
	var value := ""
	if pieces.size() > 1:
		value = pieces[1].uri_decode().strip_edges()
	params[key] = value
