import { describe, expect, it } from "vitest";
import { GameState } from "../src/core/gameState";
import { PlayingCard, Suit } from "../src/core/playingCard";

function blankGame(): GameState {
  const game = new GameState();
  game.autoFlip = false;
  return game;
}

function card(suit: number, rank: number, faceUp: boolean): PlayingCard {
  const item = new PlayingCard(suit, rank);
  item.faceUp = faceUp;
  return item;
}

function uniqueCards(game: GameState): void {
  const seen = new Set<number>();
  const piles: PlayingCard[][] = [game.stock, game.waste, ...game.foundations];
  for (let col = 0; col < 7; col += 1) {
    piles.push(game.tableaus[col].down, game.tableaus[col].up);
  }
  for (const pile of piles) {
    for (const item of pile) {
      expect(seen.has(item.id)).toBe(false);
      seen.add(item.id);
    }
  }
  expect(seen.size).toBe(52);
}

describe("GameState", () => {
  it("deals standard counts", () => {
    const game = new GameState();
    game.newGame(42, 3, true);
    expect(game.stock.length).toBe(24);
    expect(game.waste.length).toBe(0);
    for (let col = 0; col < 7; col += 1) {
      const total = game.tableaus[col].down.length + game.tableaus[col].up.length;
      expect(total).toBe(col + 1);
      expect(game.tableaus[col].up.length).toBe(1);
      expect(game.tableaus[col].down.length).toBe(col);
    }
  });

  it("reproduces the same deal from a seed", () => {
    const a = new GameState();
    const b = new GameState();
    a.newGame(7, 3, true);
    b.newGame(7, 3, true);
    expect(a.stock[0].id).toBe(b.stock[0].id);
    expect(a.tableaus[6].up[0].id).toBe(b.tableaus[6].up[0].id);
  });

  it("keeps the seed when restarting", () => {
    const game = new GameState();
    game.newGame(123, 3, true);
    const seed = game.seedValue;
    const stockId = game.stock[0].id;
    const topId = game.tableaus[6].up[0].id;
    game.drawFromStock();
    game.newGame(seed, 3, true);
    expect(game.seedValue).toBe(seed);
    expect(game.stock[0].id).toBe(stockId);
    expect(game.tableaus[6].up[0].id).toBe(topId);
    expect(game.waste.length).toBe(0);
  });

  it("previews and finishes auto collect", () => {
    const game = blankGame();
    for (let suit = 0; suit < 4; suit += 1) {
      for (let rank = 1; rank <= 12; rank += 1) {
        game.foundations[suit].push(card(suit, rank, true));
      }
      game.tableaus[suit].up.push(card(suit, 13, true));
    }
    expect(game.canAutoCollect()).toBe(true);
    const moves = game.previewAutoCollectMoves();
    expect(moves.length).toBe(4);
    expect(game.isWon()).toBe(false);
    expect(game.tableaus[0].up.length).toBe(1);
    game.finishAutoCollect();
    expect(game.isWon()).toBe(true);
    expect(game.foundations[0].length).toBe(13);
    expect(game.tableaus[0].up.length).toBe(0);
  });

  it("enforces tableau rules", () => {
    const game = blankGame();
    game.tableaus[0].up.push(card(Suit.HEART, 6, true));
    expect(game.moveTableauToTableau(1, 0, 0)).toBe(false);
    game.tableaus[1].up.push(card(Suit.SPADE, 5, true));
    expect(game.moveTableauToTableau(1, 0, 0)).toBe(true);
    game.tableaus[2].up.push(card(Suit.DIAMOND, 5, true));
    expect(game.moveTableauToTableau(2, 0, 0)).toBe(false);
    game.tableaus[5].up.push(card(Suit.CLUB, 6, true));
    game.tableaus[6].up.push(card(Suit.DIAMOND, 5, true));
    expect(game.moveTableauToTableau(6, 0, 5)).toBe(true);
    expect(game.moveTableauToTableau(2, 0, 3)).toBe(false);
    game.tableaus[4].up.push(card(Suit.CLUB, 13, true));
    expect(game.moveTableauToTableau(4, 0, 3)).toBe(true);
  });

  it("enforces foundation rules", () => {
    const game = blankGame();
    game.waste.push(card(Suit.HEART, 1, true));
    expect(game.moveWasteToFoundation(0)).toBe(true);
    game.waste.push(card(Suit.HEART, 2, true));
    expect(game.moveWasteToFoundation(0)).toBe(true);
    game.waste.push(card(Suit.SPADE, 3, true));
    expect(game.moveWasteToFoundation(0)).toBe(false);
    game.waste.pop();
    game.waste.push(card(Suit.SPADE, 1, true));
    expect(game.moveWasteToFoundation(0)).toBe(false);
  });

  it("draws and recycles the stock", () => {
    const game = new GameState();
    game.newGame(99, 3, true);
    expect(game.drawFromStock()).toBe(true);
    expect(game.waste.length).toBe(3);
    expect(game.stock.length).toBe(21);
    while (game.stock.length > 0) {
      game.drawFromStock();
    }
    expect(game.waste.length).toBe(24);
    expect(game.drawFromStock()).toBe(true);
    expect(game.stock.length).toBe(24);
    expect(game.waste.length).toBe(0);
    expect(game.stock[game.stock.length - 1].faceUp).toBe(false);
  });

  it("undoes a draw", () => {
    const game = new GameState();
    game.newGame(5, 1, true);
    const before = game.stock.length;
    game.drawFromStock();
    expect(game.waste.length).toBe(1);
    expect(game.undo()).toBe(true);
    expect(game.stock.length).toBe(before);
    expect(game.waste.length).toBe(0);
    expect(game.canRedo()).toBe(true);
  });

  it("redoes and survives save/load", () => {
    const game = new GameState();
    game.newGame(5, 1, true);
    game.drawFromStock();
    expect(game.undo()).toBe(true);
    expect(game.redo()).toBe(true);
    expect(game.waste.length).toBe(1);
    expect(game.stock.length).toBe(23);
    game.undo();
    const saved = game.toDict();
    const loaded = new GameState();
    loaded.fromDict(saved);
    expect(loaded.canRedo()).toBe(true);
    expect(loaded.redo()).toBe(true);
    expect(loaded.waste.length).toBe(1);
    loaded.drawFromStock();
    expect(loaded.canRedo()).toBe(false);
  });

  it("uses standard colors and atlas frames", () => {
    const diamond = new PlayingCard(Suit.DIAMOND, 5);
    const club = new PlayingCard(Suit.CLUB, 5);
    expect(diamond.isRed()).toBe(true);
    expect(club.isRed()).toBe(false);
    expect(new PlayingCard(Suit.SPADE, 1).frontFrame()).toBe("a1_b1.png");
    expect(new PlayingCard(Suit.HEART, 1).frontFrame()).toBe("a2_b1.png");
    expect(club.frontFrame()).toBe("a3_b5.png");
    expect(diamond.frontFrame()).toBe("a4_b5.png");
  });

  it("builds debug layouts", () => {
    const faceup = new GameState();
    faceup.applyDebugLayout("faceup", 11, 3, true);
    expect(faceup.dealtCardCount()).toBe(52);
    expect(faceup.faceDownCount()).toBe(24);
    expect(faceup.stock.length).toBe(24);
    for (let col = 0; col < 7; col += 1) {
      expect(faceup.tableaus[col].down.length).toBe(0);
      expect(faceup.tableaus[col].up.length).toBe(col + 1);
    }

    const last = new GameState();
    last.applyDebugLayout("last", 11, 3, true);
    expect(last.dealtCardCount()).toBe(52);
    expect(last.faceDownCount()).toBe(1);
    expect(last.stock.length).toBe(0);
    expect(last.waste.length).toBe(24);
    expect(last.tableaus[6].down.length).toBe(1);

    const collect = new GameState();
    collect.applyDebugLayout("collect", 1, 3, true);
    expect(collect.dealtCardCount()).toBe(52);
    expect(collect.canAutoCollect()).toBe(true);
    expect(collect.previewAutoCollectMoves().length).toBe(52);

    const one = new GameState();
    one.applyDebugLayout("one", 1, 3, true);
    expect(one.dealtCardCount()).toBe(52);
    expect(one.isWon()).toBe(false);
    expect(one.tableaus[0].up.length).toBe(1);
    expect(one.moveTableauToFoundation(0, 0)).toBe(true);
    expect(one.isWon()).toBe(true);

    const win = new GameState();
    win.applyDebugLayout("win", 1, 3, true);
    expect(win.dealtCardCount()).toBe(52);
    expect(win.isWon()).toBe(true);

    uniqueCards(faceup);
    uniqueCards(last);
    uniqueCards(collect);
    uniqueCards(one);
    uniqueCards(win);
  });
});
