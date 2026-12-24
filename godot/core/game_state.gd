class_name GameState
extends RefCounted

const TABLEAU_COUNT := 7
const FOUNDATION_COUNT := 4

var stock: Array[PlayingCard] = []
var waste: Array[PlayingCard] = []
var foundations: Array = []
var tableaus: Array = []
var draw_count: int = 3
var auto_flip: bool = true
var seed_value: int = 0
var won: bool = false
var undo_stack: Array = []
var redo_stack: Array = []


func _init() -> void:
	_reset_piles()


func _reset_piles() -> void:
	stock.clear()
	waste.clear()
	foundations.clear()
	tableaus.clear()
	for _i in FOUNDATION_COUNT:
		foundations.append([])
	for _i in TABLEAU_COUNT:
		tableaus.append({"down": [], "up": []})
	won = false
	undo_stack.clear()
	redo_stack.clear()


func new_game(p_seed: int = -1, p_draw_count: int = 3, p_auto_flip: bool = true) -> void:
	_reset_piles()
	draw_count = 1 if p_draw_count == 1 else 3
	auto_flip = p_auto_flip
	seed_value = p_seed if p_seed >= 0 else int(Time.get_unix_time_from_system())
	var deck := _build_deck()
	_shuffle(deck, seed_value)
	var index := 0
	for col in TABLEAU_COUNT:
		for _n in col + 1:
			var card: PlayingCard = deck[index]
			card.face_up = false
			tableaus[col]["down"].append(card)
			index += 1
	while index < deck.size():
		var stock_card: PlayingCard = deck[index]
		stock_card.face_up = false
		stock.append(stock_card)
		index += 1
	if auto_flip:
		for col in TABLEAU_COUNT:
			_flip_tableau_top(col)


func apply_debug_layout(kind: String, p_seed: int = -1, p_draw_count: int = 3, p_auto_flip: bool = true) -> void:
	match kind:
		"faceup":
			_debug_face_up(p_seed, p_draw_count, p_auto_flip)
		"last":
			_debug_last_closed(p_seed, p_draw_count, p_auto_flip)
		"collect":
			_debug_auto_collect(p_seed, p_draw_count, p_auto_flip)
		"one":
			_debug_one_card(p_seed, p_draw_count, p_auto_flip)
		"win":
			_debug_win(p_seed, p_draw_count, p_auto_flip)
		_:
			new_game(p_seed, p_draw_count, p_auto_flip)


func face_down_count() -> int:
	var count := stock.size()
	for col in TABLEAU_COUNT:
		count += tableaus[col]["down"].size()
	return count


func dealt_card_count() -> int:
	var count := stock.size() + waste.size()
	for pile in foundations:
		count += pile.size()
	for col in TABLEAU_COUNT:
		count += tableaus[col]["down"].size() + tableaus[col]["up"].size()
	return count


func draw_from_stock() -> bool:
	if stock.is_empty():
		return recycle_waste()
	_push_undo()
	var count := mini(draw_count, stock.size())
	for _i in count:
		var card: PlayingCard = stock.pop_back()
		card.face_up = true
		waste.append(card)
	return true


func recycle_waste() -> bool:
	if not stock.is_empty() or waste.is_empty():
		return false
	_push_undo()
	while not waste.is_empty():
		var card: PlayingCard = waste.pop_back()
		card.face_up = false
		stock.append(card)
	return true


func flip_tableau(col: int) -> bool:
	if col < 0 or col >= TABLEAU_COUNT:
		return false
	if not tableaus[col]["up"].is_empty() or tableaus[col]["down"].is_empty():
		return false
	_push_undo()
	_flip_tableau_top(col)
	_check_win()
	return true


func move_waste_to_foundation(found: int) -> bool:
	if waste.is_empty() or not _foundation_accepts(found, waste.back()):
		return false
	_push_undo()
	var card: PlayingCard = waste.pop_back()
	foundations[found].append(card)
	_after_move()
	return true


func move_waste_to_tableau(col: int) -> bool:
	if waste.is_empty() or not _tableau_accepts(col, waste.back()):
		return false
	_push_undo()
	tableaus[col]["up"].append(waste.pop_back())
	_after_move()
	return true


func move_foundation_to_tableau(found: int, col: int) -> bool:
	if foundations[found].is_empty():
		return false
	var card: PlayingCard = foundations[found].back()
	if not _tableau_accepts(col, card):
		return false
	_push_undo()
	tableaus[col]["up"].append(foundations[found].pop_back())
	_after_move()
	return true


func move_tableau_to_foundation(col: int, found: int) -> bool:
	if tableaus[col]["up"].is_empty():
		return false
	var card: PlayingCard = tableaus[col]["up"].back()
	if not _foundation_accepts(found, card):
		return false
	_push_undo()
	foundations[found].append(tableaus[col]["up"].pop_back())
	_maybe_flip(col)
	_after_move()
	return true


func move_tableau_to_tableau(from_col: int, start_index: int, to_col: int) -> bool:
	if from_col == to_col:
		return false
	var up: Array = tableaus[from_col]["up"]
	if start_index < 0 or start_index >= up.size():
		return false
	var moving: PlayingCard = up[start_index]
	if not _tableau_accepts(to_col, moving):
		return false
	_push_undo()
	var chunk: Array = up.slice(start_index, up.size())
	tableaus[from_col]["up"] = up.slice(0, start_index)
	for card in chunk:
		tableaus[to_col]["up"].append(card)
	_maybe_flip(from_col)
	_after_move()
	return true


func try_auto_foundation_from_waste() -> bool:
	if waste.is_empty():
		return false
	for found in FOUNDATION_COUNT:
		if _foundation_accepts(found, waste.back()):
			return move_waste_to_foundation(found)
	return false


func try_auto_foundation_from_tableau(col: int) -> bool:
	if tableaus[col]["up"].is_empty():
		return false
	for found in FOUNDATION_COUNT:
		if _foundation_accepts(found, tableaus[col]["up"].back()):
			return move_tableau_to_foundation(col, found)
	return false


func undo() -> bool:
	if undo_stack.is_empty():
		return false
	redo_stack.append(_snapshot())
	_restore(undo_stack.pop_back())
	return true


func redo() -> bool:
	if redo_stack.is_empty():
		return false
	undo_stack.append(_snapshot())
	_restore(redo_stack.pop_back())
	return true


func can_undo() -> bool:
	return not undo_stack.is_empty()


func can_redo() -> bool:
	return not redo_stack.is_empty()


func is_won() -> bool:
	return won


func tableau_fan_offset(col: int) -> int:
	var up_count: int = tableaus[col]["up"].size()
	if up_count > 10:
		return 22
	if up_count > 8:
		return 28
	return 38


func to_dict() -> Dictionary:
	var data := _snapshot()
	data["undo_stack"] = undo_stack.duplicate(true)
	data["redo_stack"] = redo_stack.duplicate(true)
	return data


func from_dict(data: Dictionary) -> void:
	_restore(data)
	undo_stack = _stack_from_data(data.get("undo_stack", []))
	redo_stack = _stack_from_data(data.get("redo_stack", []))


func _after_move() -> void:
	_check_win()


func can_auto_collect() -> bool:
	if won:
		return false
	if not stock.is_empty() or not waste.is_empty():
		return false
	for col in TABLEAU_COUNT:
		if not tableaus[col]["down"].is_empty():
			return false
	return int(next_auto_collect_target().get("col", -1)) >= 0


func next_auto_collect_target() -> Dictionary:
	var best_col := -1
	var best_id := 999
	for col in TABLEAU_COUNT:
		if tableaus[col]["up"].is_empty():
			continue
		var card: PlayingCard = tableaus[col]["up"].back()
		if card.id < best_id and _any_foundation_accepts(card):
			best_id = card.id
			best_col = col
	if best_col < 0:
		return {}
	var top: PlayingCard = tableaus[best_col]["up"].back()
	for found in FOUNDATION_COUNT:
		if _foundation_accepts(found, top):
			return {"col": best_col, "found": found, "card_id": top.id}
	return {}


func apply_auto_collect_step() -> bool:
	if not can_auto_collect():
		return false
	var target := next_auto_collect_target()
	if target.is_empty():
		return false
	var col := int(target["col"])
	var found := int(target["found"])
	foundations[found].append(tableaus[col]["up"].pop_back())
	_check_win()
	return true


func preview_auto_collect_moves() -> Array:
	var moves: Array = []
	if not can_auto_collect():
		return moves
	var sim_foundations: Array = []
	for pile in foundations:
		sim_foundations.append(pile.duplicate())
	var sim_ups: Array = []
	for col in TABLEAU_COUNT:
		sim_ups.append(tableaus[col]["up"].duplicate())
	while true:
		var best_col := -1
		var best_id := 999
		for col in TABLEAU_COUNT:
			if sim_ups[col].is_empty():
				continue
			var card: PlayingCard = sim_ups[col].back()
			if card.id < best_id and _any_sim_foundation_accepts(sim_foundations, card):
				best_id = card.id
				best_col = col
		if best_col < 0:
			break
		var top: PlayingCard = sim_ups[best_col].back()
		var dest := -1
		for found in FOUNDATION_COUNT:
			if _foundation_pile_accepts(sim_foundations[found], top):
				dest = found
				break
		if dest < 0:
			break
		moves.append({"col": best_col, "found": dest, "card_id": top.id})
		sim_foundations[dest].append(sim_ups[best_col].pop_back())
	return moves


func _check_win() -> void:
	for found in foundations:
		if found.size() != 13:
			won = false
			return
	won = true


func finish_auto_collect() -> void:
	while apply_auto_collect_step():
		pass


func _any_foundation_accepts(card: PlayingCard) -> bool:
	for found in FOUNDATION_COUNT:
		if _foundation_accepts(found, card):
			return true
	return false


func _any_sim_foundation_accepts(sim_foundations: Array, card: PlayingCard) -> bool:
	for pile in sim_foundations:
		if _foundation_pile_accepts(pile, card):
			return true
	return false


func _foundation_accepts(found: int, card: PlayingCard) -> bool:
	if found < 0 or found >= FOUNDATION_COUNT or card == null:
		return false
	return _foundation_pile_accepts(foundations[found], card)


func _foundation_pile_accepts(pile: Array, card: PlayingCard) -> bool:
	if card == null:
		return false
	if pile.is_empty():
		return card.rank == 1
	var top: PlayingCard = pile.back()
	return top.suit == card.suit and card.rank == top.rank + 1


func _tableau_accepts(col: int, card: PlayingCard) -> bool:
	if col < 0 or col >= TABLEAU_COUNT or card == null:
		return false
	var up: Array = tableaus[col]["up"]
	var down: Array = tableaus[col]["down"]
	if up.is_empty():
		if down.is_empty():
			return card.rank == 13
		return false
	var top: PlayingCard = up.back()
	return top.is_red() != card.is_red() and top.rank == card.rank + 1


func _maybe_flip(col: int) -> void:
	if auto_flip:
		_flip_tableau_top(col)


func _flip_tableau_top(col: int) -> void:
	if tableaus[col]["up"].is_empty() and not tableaus[col]["down"].is_empty():
		var card: PlayingCard = tableaus[col]["down"].pop_back()
		card.face_up = true
		tableaus[col]["up"].append(card)


func _prepare_debug_game(p_seed: int, p_draw_count: int, p_auto_flip: bool) -> void:
	_reset_piles()
	draw_count = 1 if p_draw_count == 1 else 3
	auto_flip = p_auto_flip
	seed_value = p_seed if p_seed >= 0 else 1


func _debug_face_up(p_seed: int, p_draw_count: int, p_auto_flip: bool) -> void:
	new_game(p_seed, p_draw_count, p_auto_flip)
	_reveal_tableau_leaving(0)


func _debug_last_closed(p_seed: int, p_draw_count: int, p_auto_flip: bool) -> void:
	new_game(p_seed, p_draw_count, p_auto_flip)
	_reveal_tableau_leaving(1)
	_reveal_stock_to_waste()


func _debug_auto_collect(p_seed: int, p_draw_count: int, p_auto_flip: bool) -> void:
	_prepare_debug_game(p_seed, p_draw_count, p_auto_flip)
	for suit in FOUNDATION_COUNT:
		for rank in range(13, 0, -1):
			var card := PlayingCard.new(suit, rank)
			card.face_up = true
			tableaus[suit]["up"].append(card)


func _debug_one_card(p_seed: int, p_draw_count: int, p_auto_flip: bool) -> void:
	_prepare_debug_game(p_seed, p_draw_count, p_auto_flip)
	for suit in FOUNDATION_COUNT:
		var last_rank := 12 if suit == PlayingCard.Suit.SPADE else 13
		for rank in range(1, last_rank + 1):
			var card := PlayingCard.new(suit, rank)
			card.face_up = true
			foundations[suit].append(card)
	var king := PlayingCard.new(PlayingCard.Suit.SPADE, 13)
	king.face_up = true
	tableaus[0]["up"].append(king)


func _debug_win(p_seed: int, p_draw_count: int, p_auto_flip: bool) -> void:
	_prepare_debug_game(p_seed, p_draw_count, p_auto_flip)
	for suit in FOUNDATION_COUNT:
		for rank in range(1, 14):
			var card := PlayingCard.new(suit, rank)
			card.face_up = true
			foundations[suit].append(card)
	won = true


func _reveal_tableau_leaving(keep_down: int) -> void:
	for col in TABLEAU_COUNT:
		var leave := keep_down if col == TABLEAU_COUNT - 1 else 0
		while tableaus[col]["down"].size() > leave:
			_reveal_next_down(col)
	while _tableau_down_total() > keep_down:
		var revealed := false
		for col in TABLEAU_COUNT:
			if tableaus[col]["down"].is_empty():
				continue
			_reveal_next_down(col)
			revealed = true
			break
		if not revealed:
			break


func _reveal_next_down(col: int) -> void:
	if col < 0 or col >= TABLEAU_COUNT or tableaus[col]["down"].is_empty():
		return
	var card: PlayingCard = tableaus[col]["down"].pop_back()
	card.face_up = true
	tableaus[col]["up"].append(card)


func _tableau_down_total() -> int:
	var count := 0
	for col in TABLEAU_COUNT:
		count += tableaus[col]["down"].size()
	return count


func _reveal_stock_to_waste() -> void:
	while not stock.is_empty():
		var card: PlayingCard = stock.pop_back()
		card.face_up = true
		waste.append(card)


func _build_deck() -> Array[PlayingCard]:
	var deck: Array[PlayingCard] = []
	for suit in 4:
		for rank in range(1, 14):
			deck.append(PlayingCard.new(suit, rank))
	return deck


func _shuffle(deck: Array[PlayingCard], p_seed: int) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = p_seed
	for i in range(deck.size() - 1, 0, -1):
		var j := rng.randi_range(0, i)
		var tmp: PlayingCard = deck[i]
		deck[i] = deck[j]
		deck[j] = tmp


func _push_undo() -> void:
	undo_stack.append(_snapshot())
	redo_stack.clear()


func _stack_from_data(items: Variant) -> Array:
	var out: Array = []
	if typeof(items) != TYPE_ARRAY:
		return out
	for item in items:
		if typeof(item) == TYPE_DICTIONARY:
			out.append(item)
	return out


func _snapshot() -> Dictionary:
	var foundation_data: Array = []
	for pile in foundations:
		foundation_data.append(_cards_to_dicts(pile))
	var tableau_data: Array = []
	for col in tableaus:
		tableau_data.append({
			"down": _cards_to_dicts(col["down"]),
			"up": _cards_to_dicts(col["up"]),
		})
	return {
		"stock": _cards_to_dicts(stock),
		"waste": _cards_to_dicts(waste),
		"foundations": foundation_data,
		"tableaus": tableau_data,
		"draw_count": draw_count,
		"auto_flip": auto_flip,
		"seed_value": seed_value,
		"won": won,
	}


func _restore(data: Dictionary) -> void:
	stock = _dicts_to_cards(data.get("stock", []))
	waste = _dicts_to_cards(data.get("waste", []))
	foundations.clear()
	for pile in data.get("foundations", []):
		foundations.append(_dicts_to_cards(pile))
	tableaus.clear()
	for col in data.get("tableaus", []):
		tableaus.append({
			"down": _dicts_to_cards(col.get("down", [])),
			"up": _dicts_to_cards(col.get("up", [])),
		})
	draw_count = int(data.get("draw_count", 3))
	auto_flip = bool(data.get("auto_flip", true))
	seed_value = int(data.get("seed_value", 0))
	won = bool(data.get("won", false))


func _cards_to_dicts(cards: Array) -> Array:
	var out: Array = []
	for card in cards:
		out.append(card.to_dict())
	return out


func _dicts_to_cards(items: Array) -> Array[PlayingCard]:
	var out: Array[PlayingCard] = []
	for item in items:
		out.append(PlayingCard.from_dict(item))
	return out
