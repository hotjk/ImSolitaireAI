extends SceneTree

func _init() -> void:
	call_deferred("_run")


func _run() -> void:
	var packed := load("res://scenes/main.tscn") as PackedScene
	var main := packed.instantiate()
	root.add_child(main)
	await process_frame
	await process_frame
	_save("user://preview_home.png")

	var home: Control = main._current
	home._show_page(home.Page.SETTINGS, false)
	await process_frame
	await process_frame
	_save("user://preview_settings.png")

	home._show_page(home.Page.ABOUT, false)
	await process_frame
	await process_frame
	_save("user://preview_about.png")

	home._show_page(home.Page.SCENES, false)
	await process_frame
	await process_frame
	_save("user://preview_scenes.png")

	var settings := root.get_node_or_null("/root/Settings")
	if settings:
		settings.start_animation = false
	if main.has_method("_start_game"):
		main._start_game(0)
	await process_frame
	await process_frame
	await process_frame
	_save("user://preview_game.png")

	var game: Control = main._current
	if game.has_method("_toggle_pause"):
		game._toggle_pause()
	await create_timer(0.55).timeout
	_save("user://preview_pause.png")
	quit()


func _save(path: String) -> void:
	var image := root.get_viewport().get_texture().get_image()
	if image:
		image.save_png(path)
		print("saved ", path, " ", image.get_width(), "x", image.get_height())
	else:
		print("no image for ", path)
