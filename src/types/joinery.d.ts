// joinery-core ships plain JavaScript (joinery-react brings its own types).
declare module '@codecaros/joinery-core/behaviors/view.js' {
  export function changeView(
    update: () => void,
    options?: { direction?: 'forward' | 'back' },
  ): Promise<void>;
}
