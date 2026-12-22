class_name PlayingCard
extends RefCounted

enum Suit { SPADE = 0, HEART = 1, DIAMOND = 2, CLUB = 3 }

var id: int = 0
var suit: int = Suit.SPADE
var rank: int = 1
var face_up: bool = false


func _init(p_suit: int = Suit.SPADE, p_rank: int = 1) -> void:
	suit = p_suit
	rank = p_rank
	id = (rank - 1) * 4 + suit


func is_red() -> bool:
	return suit == Suit.HEART or suit == Suit.DIAMOND


func front_frame() -> String:
	# Atlas order is spade, heart, club, diamond, while suit ids are
	# spade, heart, diamond, club.
	var atlas_suit := suit
	if suit == Suit.DIAMOND:
		atlas_suit = 3
	elif suit == Suit.CLUB:
		atlas_suit = 2
	return "a%d_b%d.png" % [atlas_suit + 1, rank]


func duplicate_card() -> PlayingCard:
	var copy := PlayingCard.new(suit, rank)
	copy.face_up = face_up
	return copy


func to_dict() -> Dictionary:
	return {
		"suit": suit,
		"rank": rank,
		"face_up": face_up,
	}


static func from_dict(data: Dictionary) -> PlayingCard:
	var card := PlayingCard.new(int(data.get("suit", 0)), int(data.get("rank", 1)))
	card.face_up = bool(data.get("face_up", false))
	return card
