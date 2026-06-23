export type PinpoleCanvasTheme = "light" | "dark";

let canvasUiTheme: PinpoleCanvasTheme = "light";

export function getCanvasUiTheme(): PinpoleCanvasTheme {
  return canvasUiTheme;
}

export function setCanvasUiTheme(theme: PinpoleCanvasTheme): PinpoleCanvasTheme {
  canvasUiTheme = theme;
  return canvasUiTheme;
}

export function toggleCanvasUiTheme(): PinpoleCanvasTheme {
  return setCanvasUiTheme(canvasUiTheme === "light" ? "dark" : "light");
}
