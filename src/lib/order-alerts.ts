import { useEffect, useState } from "react";
import { apiGet } from "@/lib/api";
import { showToast } from "@/lib/toast";

/** Fired on window when a new order arrives, so open order lists can reload. */
export const NEW_ORDER_EVENT = "nethras:new-order";

const CHECK_EVERY_MS = 30_000;

type Row = { Orderkey: string; CreatedOn: string };

// kept outside React: every admin page mounts its own layout
let known: Set<string> | null = null;
let audio: AudioContext | null = null;

function beep() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
    [880, 1320].forEach((pitch, i) => {
      const tone = audio!.createOscillator();
      const volume = audio!.createGain();
      const start = audio!.currentTime + i * 0.2;
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.25, start);
      volume.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      tone.connect(volume).connect(audio!.destination);
      tone.start(start);
      tone.stop(start + 0.2);
    });
  } catch {
    // no sound support: the on-screen message still shows
  }
}

/** Checks for orders while the admin panel is open. Returns today's order count. */
export function useOrderAlerts() {
  const [todayCount, setTodayCount] = useState(0);

  useEffect(() => {
    let active = true;
    const check = () =>
      apiGet<Row[]>("/api/orders.php")
        .then((orders) => {
          if (!active) return;
          const today = new Date().toDateString();
          setTodayCount(
            orders.filter((o) => new Date(o.CreatedOn).toDateString() === today).length,
          );
          const fresh = known ? orders.filter((o) => !known!.has(o.Orderkey)).length : 0;
          known = new Set(orders.map((o) => o.Orderkey));
          if (fresh) {
            beep();
            showToast(
              fresh === 1 ? "New order received!" : `${fresh} new orders received!`,
              "success",
            );
            window.dispatchEvent(new Event(NEW_ORDER_EVENT));
          }
        })
        .catch(() => {}); // try again on the next round

    void check();
    const timer = setInterval(check, CHECK_EVERY_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return todayCount;
}
