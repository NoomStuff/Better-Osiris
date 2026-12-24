/** Matches the docking breakpoint in OverlayPanel.css. */
const DOCKED_PANEL_MEDIA = "(min-width: 1360px)";

export const arePanelsDocked = () => window.matchMedia(DOCKED_PANEL_MEDIA).matches;
