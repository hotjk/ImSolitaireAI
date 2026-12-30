import { PlayingCard, Suit, type CardDict } from "./playingCard";
import { SeededRng } from "./rng";

export const TABLEAU_COUNT = 7;
export const FOUNDATION_COUNT = 4;

export interface TableauPile {
  down: PlayingCard[];
  up: PlayingCard[];
}

export interface AutoCollectMove {
  col: number;
  found: number;
  card_id: number;
}

export interface GameSnapshot {
  stock: CardDict[];
  waste: CardDict[];
  foundations: CardDict[][];
  tableaus: { down: CardDict[]; up: CardDict[] }[];
  draw_count: number;
  auto_flip: boolean;
  seed_value: number;
  won: boolean;
}

export interface GameSave extends GameSnapshot {
  undo_stack?: GameSnapshot[];
  redo_stack?: GameSnapshot[];
}

export class GameState {
  stock: PlayingCard[] = [];
  waste: PlayingCard[] = [];
  foundations: PlayingCard[][] = [];
  tableaus: TableauPile[] = [];
  drawCount = 3;
  autoFlip = true;
  seedValue = 0;
  won = false;
  undoStack: GameSnapshot[] = [];
  redoStack: GameSnapshot[] = [];

  constructor() {
    this.resetPiles();
  }

  private resetPiles(): void {
    this.stock = [];
    this.waste = [];
    this.foundations = [];
    this.tableaus = [];
    for (let i = 0; i < FOUNDATION_COUNT; i += 1) {
      this.foundations.push([]);
    }
    for (let i = 0; i < TABLEAU_COUNT; i += 1) {
      this.tableaus.push({ down: [], up: [] });
    }
    this.won = false;
    this.undoStack = [];
    this.redoStack = [];
  }

  newGame(seed = -1, drawCount = 3, autoFlip = true): void {
    this.resetPiles();
    this.drawCount = drawCount === 1 ? 1 : 3;
    this.autoFlip = autoFlip;
    this.seedValue = seed >= 0 ? seed : Math.floor(Date.now() / 1000);
    const deck = this.buildDeck();
    this.shuffle(deck, this.seedValue);
    let index = 0;
    for (let col = 0; col < TABLEAU_COUNT; col += 1) {
      for (let n = 0; n < col + 1; n += 1) {
        const card = deck[index];
        card.faceUp = false;
        this.tableaus[col].down.push(card);
        index += 1;
      }
    }
    while (index < deck.length) {
      const stockCard = deck[index];
      stockCard.faceUp = false;
      this.stock.push(stockCard);
      index += 1;
    }
    if (this.autoFlip) {
      for (let col = 0; col < TABLEAU_COUNT; col += 1) {
        this.flipTableauTop(col);
      }
    }
  }

  applyDebugLayout(kind: string, seed = -1, drawCount = 3, autoFlip = true): void {
    switch (kind) {
      case "faceup":
        this.debugFaceUp(seed, drawCount, autoFlip);
        break;
      case "last":
        this.debugLastClosed(seed, drawCount, autoFlip);
        break;
      case "collect":
        this.debugAutoCollect(seed, drawCount, autoFlip);
        break;
      case "one":
        this.debugOneCard(seed, drawCount, autoFlip);
        break;
      case "win":
        this.debugWin(seed, drawCount, autoFlip);
        break;
      default:
        this.newGame(seed, drawCount, autoFlip);
    }
  }

  faceDownCount(): number {
    let count = this.stock.length;
    for (let col = 0; col < TABLEAU_COUNT; col += 1) {
      count += this.tableaus[col].down.length;
    }
    return count;
  }

  dealtCardCount(): number {
    let count = this.stock.length + this.waste.length;
    for (const pile of this.foundations) {
      count += pile.length;
    }
    for (let col = 0; col < TABLEAU_COUNT; col += 1) {
      count += this.tableaus[col].down.length + this.tableaus[col].up.length;
    }
    return count;
  }

  drawFromStock(): boolean {
    if (this.stock.length === 0) {
      return this.recycleWaste();
    }
    this.pushUndo();
    const count = Math.min(this.drawCount, this.stock.length);
    for (let i = 0; i < count; i += 1) {
      const card = this.stock.pop()!;
      card.faceUp = true;
      this.waste.push(card);
    }
    return true;
  }

  recycleWaste(): boolean {
    if (this.stock.length > 0 || this.waste.length === 0) {
      return false;
    }
    this.pushUndo();
    while (this.waste.length > 0) {
      const card = this.waste.pop()!;
      card.faceUp = false;
      this.stock.push(card);
    }
    return true;
  }

  flipTableau(col: number): boolean {
    if (col < 0 || col >= TABLEAU_COUNT) {
      return false;
    }
    if (this.tableaus[col].up.length > 0 || this.tableaus[col].down.length === 0) {
      return false;
    }
    this.pushUndo();
    this.flipTableauTop(col);
    this.checkWin();
    return true;
  }

  moveWasteToFoundation(found: number): boolean {
    if (this.waste.length === 0 || !this.foundationAccepts(found, this.waste[this.waste.length - 1])) {
      return false;
    }
    this.pushUndo();
    const card = this.waste.pop()!;
    this.foundations[found].push(card);
    this.afterMove();
    return true;
  }

  moveWasteToTableau(col: number): boolean {
    if (this.waste.length === 0 || !this.tableauAccepts(col, this.waste[this.waste.length - 1])) {
      return false;
    }
    this.pushUndo();
    this.tableaus[col].up.push(this.waste.pop()!);
    this.afterMove();
    return true;
  }

  moveFoundationToTableau(found: number, col: number): boolean {
    if (this.foundations[found].length === 0) {
      return false;
    }
    const card = this.foundations[found][this.foundations[found].length - 1];
    if (!this.tableauAccepts(col, card)) {
      return false;
    }
    this.pushUndo();
    this.tableaus[col].up.push(this.foundations[found].pop()!);
    this.afterMove();
    return true;
  }

  moveTableauToFoundation(col: number, found: number): boolean {
    if (this.tableaus[col].up.length === 0) {
      return false;
    }
    const card = this.tableaus[col].up[this.tableaus[col].up.length - 1];
    if (!this.foundationAccepts(found, card)) {
      return false;
    }
    this.pushUndo();
    this.foundations[found].push(this.tableaus[col].up.pop()!);
    this.maybeFlip(col);
    this.afterMove();
    return true;
  }

  moveTableauToTableau(fromCol: number, startIndex: number, toCol: number): boolean {
    if (fromCol === toCol) {
      return false;
    }
    const up = this.tableaus[fromCol].up;
    if (startIndex < 0 || startIndex >= up.length) {
      return false;
    }
    const moving = up[startIndex];
    if (!this.tableauAccepts(toCol, moving)) {
      return false;
    }
    this.pushUndo();
    const chunk = up.slice(startIndex);
    this.tableaus[fromCol].up = up.slice(0, startIndex);
    for (const card of chunk) {
      this.tableaus[toCol].up.push(card);
    }
    this.maybeFlip(fromCol);
    this.afterMove();
    return true;
  }

  tryAutoFoundationFromWaste(): boolean {
    if (this.waste.length === 0) {
      return false;
    }
    for (let found = 0; found < FOUNDATION_COUNT; found += 1) {
      if (this.foundationAccepts(found, this.waste[this.waste.length - 1])) {
        return this.moveWasteToFoundation(found);
      }
    }
    return false;
  }

  tryAutoFoundationFromTableau(col: number): boolean {
    if (this.tableaus[col].up.length === 0) {
      return false;
    }
    for (let found = 0; found < FOUNDATION_COUNT; found += 1) {
      if (this.foundationAccepts(found, this.tableaus[col].up[this.tableaus[col].up.length - 1])) {
        return this.moveTableauToFoundation(col, found);
      }
    }
    return false;
  }

  undo(): boolean {
    if (this.undoStack.length === 0) {
      return false;
    }
    this.redoStack.push(this.snapshot());
    this.restore(this.undoStack.pop()!);
    return true;
  }

  redo(): boolean {
    if (this.redoStack.length === 0) {
      return false;
    }
    this.undoStack.push(this.snapshot());
    this.restore(this.redoStack.pop()!);
    return true;
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  isWon(): boolean {
    return this.won;
  }

  tableauFanOffset(col: number): number {
    const upCount = this.tableaus[col].up.length;
    if (upCount > 10) {
      return 22;
    }
    if (upCount > 8) {
      return 28;
    }
    return 38;
  }

  toDict(): GameSave {
    const data: GameSave = this.snapshot();
    data.undo_stack = this.undoStack.map((item) => structuredClone(item));
    data.redo_stack = this.redoStack.map((item) => structuredClone(item));
    return data;
  }

  fromDict(data: GameSave): void {
    this.restore(data);
    this.undoStack = this.stackFromData(data.undo_stack);
    this.redoStack = this.stackFromData(data.redo_stack);
  }

  canAutoCollect(): boolean {
    if (this.won) {
      return false;
    }
    if (this.stock.length > 0 || this.waste.length > 0) {
      return false;
    }
    for (let col = 0; col < TABLEAU_COUNT; col += 1) {
      if (this.tableaus[col].down.length > 0) {
        return false;
      }
    }
    return (this.nextAutoCollectTarget()?.col ?? -1) >= 0;
  }

  nextAutoCollectTarget(): AutoCollectMove | null {
    let bestCol = -1;
    let bestId = 999;
    for (let col = 0; col < TABLEAU_COUNT; col += 1) {
      if (this.tableaus[col].up.length === 0) {
        continue;
      }
      const card = this.tableaus[col].up[this.tableaus[col].up.length - 1];
      if (card.id < bestId && this.anyFoundationAccepts(card)) {
        bestId = card.id;
        bestCol = col;
      }
    }
    if (bestCol < 0) {
      return null;
    }
    const top = this.tableaus[bestCol].up[this.tableaus[bestCol].up.length - 1];
    for (let found = 0; found < FOUNDATION_COUNT; found += 1) {
      if (this.foundationAccepts(found, top)) {
        return { col: bestCol, found, card_id: top.id };
      }
    }
    return null;
  }

  applyAutoCollectStep(): boolean {
    if (!this.canAutoCollect()) {
      return false;
    }
    const target = this.nextAutoCollectTarget();
    if (!target) {
      return false;
    }
    this.foundations[target.found].push(this.tableaus[target.col].up.pop()!);
    this.checkWin();
    return true;
  }

  previewAutoCollectMoves(): AutoCollectMove[] {
    const moves: AutoCollectMove[] = [];
    if (!this.canAutoCollect()) {
      return moves;
    }
    const simFoundations = this.foundations.map((pile) => pile.slice());
    const simUps = this.tableaus.map((col) => col.up.slice());
    while (true) {
      let bestCol = -1;
      let bestId = 999;
      for (let col = 0; col < TABLEAU_COUNT; col += 1) {
        if (simUps[col].length === 0) {
          continue;
        }
        const card = simUps[col][simUps[col].length - 1];
        if (card.id < bestId && this.anySimFoundationAccepts(simFoundations, card)) {
          bestId = card.id;
          bestCol = col;
        }
      }
      if (bestCol < 0) {
        break;
      }
      const top = simUps[bestCol][simUps[bestCol].length - 1];
      let dest = -1;
      for (let found = 0; found < FOUNDATION_COUNT; found += 1) {
        if (this.foundationPileAccepts(simFoundations[found], top)) {
          dest = found;
          break;
        }
      }
      if (dest < 0) {
        break;
      }
      moves.push({ col: bestCol, found: dest, card_id: top.id });
      simFoundations[dest].push(simUps[bestCol].pop()!);
    }
    return moves;
  }

  finishAutoCollect(): void {
    while (this.applyAutoCollectStep()) {
      // Keep collecting until no legal move remains.
    }
  }

  private afterMove(): void {
    this.checkWin();
  }

  private checkWin(): void {
    for (const found of this.foundations) {
      if (found.length !== 13) {
        this.won = false;
        return;
      }
    }
    this.won = true;
  }

  private anyFoundationAccepts(card: PlayingCard): boolean {
    for (let found = 0; found < FOUNDATION_COUNT; found += 1) {
      if (this.foundationAccepts(found, card)) {
        return true;
      }
    }
    return false;
  }

  private anySimFoundationAccepts(simFoundations: PlayingCard[][], card: PlayingCard): boolean {
    for (const pile of simFoundations) {
      if (this.foundationPileAccepts(pile, card)) {
        return true;
      }
    }
    return false;
  }

  private foundationAccepts(found: number, card: PlayingCard | undefined): boolean {
    if (found < 0 || found >= FOUNDATION_COUNT || !card) {
      return false;
    }
    return this.foundationPileAccepts(this.foundations[found], card);
  }

  private foundationPileAccepts(pile: PlayingCard[], card: PlayingCard | undefined): boolean {
    if (!card) {
      return false;
    }
    if (pile.length === 0) {
      return card.rank === 1;
    }
    const top = pile[pile.length - 1];
    return top.suit === card.suit && card.rank === top.rank + 1;
  }

  private tableauAccepts(col: number, card: PlayingCard | undefined): boolean {
    if (col < 0 || col >= TABLEAU_COUNT || !card) {
      return false;
    }
    const up = this.tableaus[col].up;
    const down = this.tableaus[col].down;
    if (up.length === 0) {
      if (down.length === 0) {
        return card.rank === 13;
      }
      return false;
    }
    const top = up[up.length - 1];
    return top.isRed() !== card.isRed() && top.rank === card.rank + 1;
  }

  private maybeFlip(col: number): void {
    if (this.autoFlip) {
      this.flipTableauTop(col);
    }
  }

  private flipTableauTop(col: number): void {
    if (this.tableaus[col].up.length === 0 && this.tableaus[col].down.length > 0) {
      const card = this.tableaus[col].down.pop()!;
      card.faceUp = true;
      this.tableaus[col].up.push(card);
    }
  }

  private prepareDebugGame(seed: number, drawCount: number, autoFlip: boolean): void {
    this.resetPiles();
    this.drawCount = drawCount === 1 ? 1 : 3;
    this.autoFlip = autoFlip;
    this.seedValue = seed >= 0 ? seed : 1;
  }

  private debugFaceUp(seed: number, drawCount: number, autoFlip: boolean): void {
    this.newGame(seed, drawCount, autoFlip);
    this.revealTableauLeaving(0);
  }

  private debugLastClosed(seed: number, drawCount: number, autoFlip: boolean): void {
    this.newGame(seed, drawCount, autoFlip);
    this.revealTableauLeaving(1);
    this.revealStockToWaste();
  }

  private debugAutoCollect(seed: number, drawCount: number, autoFlip: boolean): void {
    this.prepareDebugGame(seed, drawCount, autoFlip);
    for (let suit = 0; suit < FOUNDATION_COUNT; suit += 1) {
      for (let rank = 13; rank >= 1; rank -= 1) {
        const card = new PlayingCard(suit, rank);
        card.faceUp = true;
        this.tableaus[suit].up.push(card);
      }
    }
  }

  private debugOneCard(seed: number, drawCount: number, autoFlip: boolean): void {
    this.prepareDebugGame(seed, drawCount, autoFlip);
    for (let suit = 0; suit < FOUNDATION_COUNT; suit += 1) {
      const lastRank = suit === Suit.SPADE ? 12 : 13;
      for (let rank = 1; rank <= lastRank; rank += 1) {
        const card = new PlayingCard(suit, rank);
        card.faceUp = true;
        this.foundations[suit].push(card);
      }
    }
    const king = new PlayingCard(Suit.SPADE, 13);
    king.faceUp = true;
    this.tableaus[0].up.push(king);
  }

  private debugWin(seed: number, drawCount: number, autoFlip: boolean): void {
    this.prepareDebugGame(seed, drawCount, autoFlip);
    for (let suit = 0; suit < FOUNDATION_COUNT; suit += 1) {
      for (let rank = 1; rank <= 13; rank += 1) {
        const card = new PlayingCard(suit, rank);
        card.faceUp = true;
        this.foundations[suit].push(card);
      }
    }
    this.won = true;
  }

  private revealTableauLeaving(keepDown: number): void {
    for (let col = 0; col < TABLEAU_COUNT; col += 1) {
      const leave = col === TABLEAU_COUNT - 1 ? keepDown : 0;
      while (this.tableaus[col].down.length > leave) {
        this.revealNextDown(col);
      }
    }
    while (this.tableauDownTotal() > keepDown) {
      let revealed = false;
      for (let col = 0; col < TABLEAU_COUNT; col += 1) {
        if (this.tableaus[col].down.length === 0) {
          continue;
        }
        this.revealNextDown(col);
        revealed = true;
        break;
      }
      if (!revealed) {
        break;
      }
    }
  }

  private revealNextDown(col: number): void {
    if (col < 0 || col >= TABLEAU_COUNT || this.tableaus[col].down.length === 0) {
      return;
    }
    const card = this.tableaus[col].down.pop()!;
    card.faceUp = true;
    this.tableaus[col].up.push(card);
  }

  private tableauDownTotal(): number {
    let count = 0;
    for (let col = 0; col < TABLEAU_COUNT; col += 1) {
      count += this.tableaus[col].down.length;
    }
    return count;
  }

  private revealStockToWaste(): void {
    while (this.stock.length > 0) {
      const card = this.stock.pop()!;
      card.faceUp = true;
      this.waste.push(card);
    }
  }

  private buildDeck(): PlayingCard[] {
    const deck: PlayingCard[] = [];
    for (let suit = 0; suit < 4; suit += 1) {
      for (let rank = 1; rank <= 13; rank += 1) {
        deck.push(new PlayingCard(suit, rank));
      }
    }
    return deck;
  }

  private shuffle(deck: PlayingCard[], seed: number): void {
    const rng = new SeededRng(seed);
    for (let i = deck.length - 1; i > 0; i -= 1) {
      const j = rng.randiRange(0, i);
      const tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }
  }

  private pushUndo(): void {
    this.undoStack.push(this.snapshot());
    this.redoStack = [];
  }

  private stackFromData(items: unknown): GameSnapshot[] {
    if (!Array.isArray(items)) {
      return [];
    }
    return items.filter((item): item is GameSnapshot => Boolean(item) && typeof item === "object");
  }

  private snapshot(): GameSnapshot {
    return {
      stock: this.cardsToDicts(this.stock),
      waste: this.cardsToDicts(this.waste),
      foundations: this.foundations.map((pile) => this.cardsToDicts(pile)),
      tableaus: this.tableaus.map((col) => ({
        down: this.cardsToDicts(col.down),
        up: this.cardsToDicts(col.up),
      })),
      draw_count: this.drawCount,
      auto_flip: this.autoFlip,
      seed_value: this.seedValue,
      won: this.won,
    };
  }

  private restore(data: Partial<GameSave>): void {
    this.stock = this.dictsToCards(data.stock ?? []);
    this.waste = this.dictsToCards(data.waste ?? []);
    this.foundations = [];
    for (const pile of data.foundations ?? []) {
      this.foundations.push(this.dictsToCards(pile));
    }
    this.tableaus = [];
    for (const col of data.tableaus ?? []) {
      this.tableaus.push({
        down: this.dictsToCards(col.down ?? []),
        up: this.dictsToCards(col.up ?? []),
      });
    }
    this.drawCount = Number(data.draw_count ?? 3);
    this.autoFlip = Boolean(data.auto_flip ?? true);
    this.seedValue = Number(data.seed_value ?? 0);
    this.won = Boolean(data.won);
  }

  private cardsToDicts(cards: PlayingCard[]): CardDict[] {
    return cards.map((card) => card.toDict());
  }

  private dictsToCards(items: CardDict[]): PlayingCard[] {
    return items.map((item) => PlayingCard.fromDict(item));
  }
}
