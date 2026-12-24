extends SceneTree

var _failed := 0
var _passed := 0


func _init() -> void:
	_test_deal_counts()
	_test_seed_reproducible()
	_test_restart_keeps_seed()
	_test_auto_collect_preview()
	_test_tableau_rules()
	_test_foundation_rules()
	_test_draw_and_recycle()
	_test_undo()
	_test_redo_and_save()
	_test_standard_colors()
	print("passed=%d failed=%d" % [_passed, _failed])
	quit(1 if _failed > 0 else 0)


func _test_deal_counts() -> void:
	var game := GameState.new()
	game.new_game(42, 3, true)
	_assert(game.stock.size() == 24, "stock should have 24 cards")
	_assert(game.waste.is_empty(), "waste starts empty")
	for col in 7:
		var total: int = game.tableaus[col]["down"].size() + game.tableaus[col]["up"].size()
		_assert(total == col + 1, "tableau %d should have %d cards" % [col, col + 1])
		_assert(game.tableaus[col]["up"].size() == 1, "auto flip should reveal top card")
		_assert(game.tableaus[col]["down"].size() == col, "remaining cards stay face down")


func _test_seed_reproducible() -> void:
	var a := GameState.new()
	var b := GameState.new()
	a.new_game(7, 3, true)
	b.new_game(7, 3, true)
	_assert(a.stock[0].id == b.stock[0].id, "same seed should deal the same stock")
	_assert(a.tableaus[6]["up"][0].id == b.tableaus[6]["up"][0].id, "same seed should deal the same tableau")


func _test_restart_keeps_seed() -> void:
	var game := GameState.new()
	game.new_game(123, 3, true)
	var seed := game.seed_value
	var stock_id: int = game.stock[0].id
	var top_id: int = game.tableaus[6]["up"][0].id
	game.draw_from_stock()
	game.new_game(seed, 3, true)
	_assert(game.seed_value == seed, "restart should keep the previous seed")
	_assert(game.stock[0].id == stock_id, "restart should deal the same stock")
	_assert(game.tableaus[6]["up"][0].id == top_id, "restart should deal the same tableau")
	_assert(game.waste.is_empty(), "restart should clear waste")


func _test_auto_collect_preview() -> void:
	var game := _blank_game()
	for suit in 4:
		for rank in range(1, 13):
			game.foundations[suit].append(_card(suit, rank, true))
		game.tableaus[suit]["up"].append(_card(suit, 13, true))
	_assert(game.can_auto_collect(), "endgame with only kings left should auto collect")
	var moves: Array = game.preview_auto_collect_moves()
	_assert(moves.size() == 4, "preview should list the four remaining kings")
	_assert(not game.is_won(), "preview must not move cards")
	_assert(game.tableaus[0]["up"].size() == 1, "preview should leave tableau cards in place")
	game.finish_auto_collect()
	_assert(game.is_won(), "finishing auto collect should win the game")
	_assert(game.foundations[0].size() == 13, "each foundation should hold 13 cards")
	_assert(game.tableaus[0]["up"].is_empty(), "collected kings should leave the tableau")


func _test_tableau_rules() -> void:
	var game := _blank_game()
	var red_six := _card(PlayingCard.Suit.HEART, 6, true)
	var black_five := _card(PlayingCard.Suit.SPADE, 5, true)
	var red_five := _card(PlayingCard.Suit.DIAMOND, 5, true)
	var king := _card(PlayingCard.Suit.CLUB, 13, true)
	game.tableaus[0]["up"].append(red_six)
	_assert(game.move_tableau_to_tableau(1, 0, 0) == false, "cannot move from empty source")
	game.tableaus[1]["up"].append(black_five)
	_assert(game.move_tableau_to_tableau(1, 0, 0), "black 5 can sit on red 6")
	game.tableaus[2]["up"].append(red_five)
	_assert(game.move_tableau_to_tableau(2, 0, 0) == false, "red 5 cannot sit on black 5")
	var club_six := _card(PlayingCard.Suit.CLUB, 6, true)
	var diamond_five := _card(PlayingCard.Suit.DIAMOND, 5, true)
	game.tableaus[5]["up"].append(club_six)
	game.tableaus[6]["up"].append(diamond_five)
	_assert(game.move_tableau_to_tableau(6, 0, 5), "red diamond 5 can sit on black club 6")
	_assert(game.move_tableau_to_tableau(2, 0, 3) == false, "red 5 cannot move to empty column")
	game.tableaus[4]["up"].append(king)
	_assert(game.move_tableau_to_tableau(4, 0, 3), "king can move to empty column")


func _test_foundation_rules() -> void:
	var game := _blank_game()
	game.waste.append(_card(PlayingCard.Suit.HEART, 1, true))
	_assert(game.move_waste_to_foundation(0), "ace can enter empty foundation")
	game.waste.append(_card(PlayingCard.Suit.HEART, 2, true))
	_assert(game.move_waste_to_foundation(0), "same suit 2 can follow ace")
	game.waste.append(_card(PlayingCard.Suit.SPADE, 3, true))
	_assert(game.move_waste_to_foundation(0) == false, "wrong suit cannot enter foundation")
	game.waste.pop_back()
	game.waste.append(_card(PlayingCard.Suit.SPADE, 1, true))
	_assert(game.move_waste_to_foundation(0) == false, "ace cannot enter occupied foundation")


func _test_draw_and_recycle() -> void:
	var game := GameState.new()
	game.new_game(99, 3, true)
	_assert(game.draw_from_stock(), "draw from stock")
	_assert(game.waste.size() == 3, "draw 3 moves three cards")
	_assert(game.stock.size() == 21, "stock shrinks by three")
	while not game.stock.is_empty():
		game.draw_from_stock()
	_assert(game.waste.size() == 24, "all stock cards reach waste")
	_assert(game.draw_from_stock(), "empty stock recycles waste")
	_assert(game.stock.size() == 24, "recycle restores stock")
	_assert(game.waste.is_empty(), "recycle clears waste")
	_assert(game.stock.back().face_up == false, "recycled cards are face down")


func _test_undo() -> void:
	var game := GameState.new()
	game.new_game(5, 1, true)
	var before := game.stock.size()
	game.draw_from_stock()
	_assert(game.waste.size() == 1, "draw 1")
	_assert(game.undo(), "undo draw")
	_assert(game.stock.size() == before, "undo restores stock")
	_assert(game.waste.is_empty(), "undo restores waste")
	_assert(game.can_redo(), "undo enables redo")


func _test_redo_and_save() -> void:
	var game := GameState.new()
	game.new_game(5, 1, true)
	game.draw_from_stock()
	_assert(game.undo(), "undo before redo")
	_assert(game.redo(), "redo draw")
	_assert(game.waste.size() == 1, "redo restores waste")
	_assert(game.stock.size() == 23, "redo restores stock")
	game.undo()
	var saved := game.to_dict()
	var loaded := GameState.new()
	loaded.from_dict(saved)
	_assert(loaded.can_redo(), "saved redo stack survives reload")
	_assert(loaded.redo(), "reloaded game can redo")
	_assert(loaded.waste.size() == 1, "reloaded redo restores waste")
	loaded.draw_from_stock()
	_assert(not loaded.can_redo(), "new action clears redo")


func _test_standard_colors() -> void:
	var diamond := PlayingCard.new(PlayingCard.Suit.DIAMOND, 5)
	var club := PlayingCard.new(PlayingCard.Suit.CLUB, 5)
	_assert(diamond.is_red(), "diamond is red")
	_assert(not club.is_red(), "club is black")
	_assert(PlayingCard.new(PlayingCard.Suit.SPADE, 1).front_frame() == "a1_b1.png", "spade uses atlas suit 1")
	_assert(PlayingCard.new(PlayingCard.Suit.HEART, 1).front_frame() == "a2_b1.png", "heart uses atlas suit 2")
	_assert(club.front_frame() == "a3_b5.png", "club uses atlas suit 3")
	_assert(diamond.front_frame() == "a4_b5.png", "diamond uses atlas suit 4")


func _blank_game() -> GameState:
	var game := GameState.new()
	game.auto_flip = false
	return game


func _card(suit: int, rank: int, face_up: bool) -> PlayingCard:
	var card := PlayingCard.new(suit, rank)
	card.face_up = face_up
	return card


func _assert(cond: bool, message: String) -> void:
	if cond:
		_passed += 1
	else:
		_failed += 1
		push_error("FAIL: %s" % message)
		print("FAIL: %s" % message)
