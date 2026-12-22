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
	var previous := false
	if settings:
		previous = settings.start_animation
		settings.start_animation = true
	main._start_game(0)
	await create_timer(0.45).timeout
	var image := root.get_viewport().get_texture().get_image()
	if image:
		image.save_png("user://preview_deal.png")
		print("saved deal ", image.get_width(), "x", image.get_height())
	if settings:
		settings.start_animation = previous
		settings.save_all()
	quit()
