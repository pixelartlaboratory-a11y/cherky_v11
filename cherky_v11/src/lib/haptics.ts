/**
 * A small physical "tick" for the moment a held card is ready to be moved.
 *
 *   · Android (Chrome, Firefox …): the Vibration API.
 *   · iPhone / iPad (Safari 17.4+): there is no Vibration API, but the system gives a light haptic tap whenever a native switch
 *     (`<input type="checkbox" switch>`) is toggled. A hidden one is kept in the page and clicked through its label — it has to be
 *     done from inside a touch / pointer gesture, which a hold on a card is.
 *   · A computer with a mouse: nothing happens (and nothing breaks).
 */
let label: HTMLLabelElement | null = null;

function iosTick() {
  if (typeof document === "undefined") return;
  if (!label || !label.isConnected) {
    label = document.createElement("label");
    label.setAttribute("aria-hidden", "true");
    label.style.cssText = "position:fixed;left:-100px;top:-100px;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    label.appendChild(input);
    document.body.appendChild(label);
  }
  label.click();
}

/** `ms`: how long the buzz lasts where the Vibration API exists (a hold's "ready" tick is short and crisp) */
export function haptic(ms = 22) {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(ms);
      return;
    }
  } catch {
    /* fall through to the iOS way */
  }
  try {
    iosTick();
  } catch {
    /* no haptics on this device */
  }
}
