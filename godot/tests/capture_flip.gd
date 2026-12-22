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
		settings.draw_count = 3
		settings.auto_flip = false
	main._start_game(0)
	await process_frame
	await process_frame
	var game: Control = main._current
	_save("user://flip_before.png")
	game._click_stock()
	for i in 12:
		await create_timer(0.1).timeout
		_save("user://flip_waste_%02d.png" % i)
	await create_timer(0.4).timeout
	_save("user://flip_waste_done.png")

	if game.state.flip_tableau(0):
		game._after_action({"tableau_flips": [0]})
		await create_timer(0.12).timeout
		_save("user://flip_tableau_mid.png")
		await create_timer(0.3).timeout
		_save("user://flip_tableau_done.png")
	if settings:
		settings.auto_flip = true
		settings.save_all()
	quit()


func _save(path: String) -> void:
	var image := root.get_viewport().get_texture().get_image()
	if image:
		image.save_png(path)
		print("saved ", path)
