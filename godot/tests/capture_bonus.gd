extends SceneTree

func _init() -> void:
	call_deferred("_run")


func _run() -> void:
	var packed := load("res://scenes/main.tscn") as PackedScene
	var main := packed.instantiate()
	root.add_child(main)
	await process_frame
	await process_frame
	var settings := root.get_node_or_null("/root/Settings")
	if settings:
		settings.start_animation = false
	if main.has_method("_start_game"):
		main._start_game(0)
	await process_frame
	await process_frame
	var game: Control = main._current
	if game and game.has_method("_show_bonus"):
		game._show_bonus()
	await create_timer(1.2).timeout
	_save("user://preview_bonus_in.png")
	await create_timer(1.3).timeout
	_save("user://preview_bonus_flip.png")
	quit()


func _save(path: String) -> void:
	var image := root.get_viewport().get_texture().get_image()
	if image:
		image.save_png(path)
		print("saved ", path, " ", image.get_width(), "x", image.get_height())
	else:
		print("no image for ", path)
