export const Suit = {
  SPADE: 0,
  HEART: 1,
  DIAMOND: 2,
  CLUB: 3,
} as const;

export type SuitId = (typeof Suit)[keyof typeof Suit];

export interface CardDict {
  suit: number;
  rank: number;
  face_up: boolean;
}

export class PlayingCard {
  id: number;
  suit: number;
  rank: number;
  faceUp = false;

  constructor(suit: number = Suit.SPADE, rank = 1) {
    this.suit = suit;
    this.rank = rank;
    this.id = (rank - 1) * 4 + suit;
  }

  isRed(): boolean {
    return this.suit === Suit.HEART || this.suit === Suit.DIAMOND;
  }

  frontFrame(): string {
    let atlasSuit = this.suit;
    if (this.suit === Suit.DIAMOND) {
      atlasSuit = 3;
    } else if (this.suit === Suit.CLUB) {
      atlasSuit = 2;
    }
    return `a${atlasSuit + 1}_b${this.rank}.png`;
  }

  duplicateCard(): PlayingCard {
    const copy = new PlayingCard(this.suit, this.rank);
    copy.faceUp = this.faceUp;
    return copy;
  }

  toDict(): CardDict {
    return {
      suit: this.suit,
      rank: this.rank,
      face_up: this.faceUp,
    };
  }

  static fromDict(data: Partial<CardDict> | undefined): PlayingCard {
    const card = new PlayingCard(Number(data?.suit ?? 0), Number(data?.rank ?? 1));
    card.faceUp = Boolean(data?.face_up);
    return card;
  }
}
