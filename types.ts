export interface Point {
  x: number;
  y: number;
}

export interface SnakeSegment extends Point {
  id: number;
}

export enum GameState {
  LOADING = 'LOADING',
  PLAYING = 'PLAYING',
  GAME_OVER = 'GAME_OVER',
  PERMISSION_DENIED = 'PERMISSION_DENIED'
}
