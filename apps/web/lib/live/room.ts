import type { RunEvent } from "@reachable/run";
import type { Room } from "livekit-client";
import { iphoneSession } from "../run/sound.ts";

const TOPIC = "run-events";

interface Handlers {
  event(event: RunEvent): void;
  /** Somebody's voice, already playing. `who` is the shop only when the participant says so. */
  audio(track: MediaStreamTrack, who: "agent" | "shop", el: HTMLMediaElement): void;
  /** The browser won't play sound until the visitor asks for it. */
  muffled(muffled: boolean): void;
  /** Back after a gap: what was missed has to be fetched. */
  back(): void;
  gone(room: Room): void;
}

/** A LiveKit room that is wired up but not connected yet, so that leaving can also cut the connecting short. */
export async function openRoom(on: Handlers): Promise<Room> {
  const { Room, RoomEvent, Track } = await import("livekit-client");
  const room = new Room();
  return room
    .on(RoomEvent.DataReceived, (payload, _from, _kind, topic) => {
      if (topic !== TOPIC) return;
      try {
        on.event(JSON.parse(new TextDecoder().decode(payload)) as RunEvent);
      } catch (error) {
        console.error("An event could not be read.", error);
      }
    })
    .on(RoomEvent.TrackSubscribed, (track, _publication, from) => {
      if (track.kind !== Track.Kind.Audio) return;
      const el = track.attach();
      el.hidden = true;
      document.body.append(el);
      on.audio(track.mediaStreamTrack, from.identity.startsWith("shop") ? "shop" : "agent", el);
    })
    .on(RoomEvent.AudioPlaybackStatusChanged, () => on.muffled(!room.canPlaybackAudio))
    .on(RoomEvent.Reconnected, on.back)
    .on(RoomEvent.Disconnected, () => on.gone(room));
}

/** Lets the microphone into the room. To the agent, that is the shopkeeper picking up. */
export async function speakInto(room: Room, mic: MediaStreamTrack) {
  const { Track } = await import("livekit-client");
  await room.localParticipant.publishTrack(mic, { source: Track.Source.Microphone });
}

export async function askForMic(): Promise<MediaStreamTrack | null> {
  if (!navigator.mediaDevices?.getUserMedia) return null;
  iphoneSession("auto");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  return stream.getAudioTracks()[0] ?? null;
}

/** Why there is no microphone, if that is what went wrong. */
export function micProblem(error: unknown): "mic" | "nomic" | null {
  if (!(error instanceof DOMException)) return null;
  if (error.name === "NotAllowedError" || error.name === "SecurityError") return "mic";
  return error.name === "NotFoundError" || error.name === "NotReadableError" ? "nomic" : null;
}
