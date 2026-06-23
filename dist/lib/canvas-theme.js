let canvasUiTheme = "light";
export function getCanvasUiTheme() {
    return canvasUiTheme;
}
export function setCanvasUiTheme(theme) {
    canvasUiTheme = theme;
    return canvasUiTheme;
}
export function toggleCanvasUiTheme() {
    return setCanvasUiTheme(canvasUiTheme === "light" ? "dark" : "light");
}
