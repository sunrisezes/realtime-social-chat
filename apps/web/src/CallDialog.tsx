import { useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track } from "livekit-client";
import { apiRequest, callInviteResultSchema, callTokenSchema } from "./api.js";
import type { CallKind } from "./api.js";

type CallContact = { name: string; initials: string; color: string };

function CallIcon({ name }: { name: "close" | "mic" | "camera" | "volume" | "phone" }) {
  const paths = {
    close: <path d="m18 6-12 12M6 6l12 12" />,
    mic: <><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8" /></>,
    camera: <><rect x="3" y="6" width="13" height="12" rx="2" /><path d="m16 10 5-3v10l-5-3" /></>,
    volume: <><path d="M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13" /></>,
    phone: <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7l.5 3.1a2 2 0 0 1-.6 1.7L7.1 10.4a16 16 0 0 0 6 6l1.9-1.9a2 2 0 0 1 1.7-.6l3.1.5a2 2 0 0 1 2.2 2.5z" />
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

export function CallDialog({
  conversationId,
  contact,
  kind,
  csrfToken,
  initiate,
  onEnd
}: {
  conversationId: string;
  contact: CallContact;
  kind: CallKind;
  csrfToken: string;
  initiate: boolean;
  onEnd: () => void;
}) {
  const mediaContainer = useRef<HTMLDivElement>(null);
  const roomRef = useRef<Room | null>(null);
  const speakerMutedRef = useRef(false);
  const [status, setStatus] = useState("Connecting…");
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(kind === "video");
  const [speakerMuted, setSpeakerMuted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let room: Room | undefined;

    async function connect() {
      try {
        if (initiate) {
          await apiRequest(
            "/api/v1/calls/invite",
            callInviteResultSchema,
            {
              method: "POST",
              body: { conversationId, kind },
              csrfToken
            }
          );
        }

        const credentials = await apiRequest(
          "/api/v1/calls/token",
          callTokenSchema,
          { method: "POST", body: { conversationId }, csrfToken }
        );
        if (cancelled) return;
        room = new Room();
        roomRef.current = room;
        room.on(RoomEvent.TrackSubscribed, (track) => {
          const element = track.attach();
          element.className = track.kind === Track.Kind.Video ? "call-remote-video" : "call-remote-audio";
          if (element instanceof HTMLAudioElement) element.muted = speakerMutedRef.current;
          mediaContainer.current?.appendChild(element);
        });
        room.on(RoomEvent.TrackUnsubscribed, (track) => {
          for (const element of track.detach()) element.remove();
        });
        room.on(RoomEvent.Disconnected, () => {
          if (!cancelled) setStatus("Call disconnected");
        });

        await room.connect(credentials.url, credentials.token);
        if (cancelled) {
          await room.disconnect();
          return;
        }
        await room.localParticipant.setMicrophoneEnabled(true);
        if (cancelled) {
          await room.disconnect();
          return;
        }
        if (kind === "video") await room.localParticipant.setCameraEnabled(true);
        for (const publication of room.localParticipant.videoTrackPublications.values()) {
          const element = publication.track?.attach();
          if (element) {
            element.className = "call-local-video";
            element.muted = true;
            mediaContainer.current?.appendChild(element);
          }
        }
        if (!cancelled) setStatus("Connected");
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : "The call could not be connected.");
          setStatus("Connection failed");
        }
      }
    }

    void connect();
    return () => {
      cancelled = true;
      if (roomRef.current === room) roomRef.current = null;
      if (room) void room.disconnect();
      mediaContainer.current?.replaceChildren();
    };
  }, [conversationId, csrfToken, initiate, kind]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onEnd();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onEnd]);

  async function toggleMicrophone() {
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.localParticipant.setMicrophoneEnabled(muted);
      setMuted(!muted);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Microphone could not be changed.");
    }
  }

  async function toggleCamera() {
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.localParticipant.setCameraEnabled(!cameraOn);
      setCameraOn(!cameraOn);
      setError("");
      if (!cameraOn) {
        for (const publication of room.localParticipant.videoTrackPublications.values()) {
          const element = publication.track?.attach();
          if (element) {
            element.className = "call-local-video";
            element.muted = true;
            mediaContainer.current?.appendChild(element);
          }
        }
      } else {
        mediaContainer.current?.querySelectorAll(".call-local-video").forEach((element) => element.remove());
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Camera could not be changed.");
    }
  }

  function toggleSpeaker() {
    const nextMuted = !speakerMutedRef.current;
    speakerMutedRef.current = nextMuted;
    mediaContainer.current?.querySelectorAll("audio").forEach((element) => {
      element.muted = nextMuted;
    });
    setSpeakerMuted(nextMuted);
  }

  return (
    <div className="call-backdrop">
      <section
        className={`call-dialog${kind === "video" ? " call-video" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="call-title"
      >
        <button className="call-close icon-button" aria-label="End call" onClick={onEnd}>
          <CallIcon name="close" />
        </button>
        <div className="call-media" ref={mediaContainer} aria-label="Call media" />
        <span className={`avatar avatar-${contact.color}`}>{contact.initials}</span>
        <h2 id="call-title">{contact.name}</h2>
        <p className="call-state">{kind === "video" ? "Video call" : "Voice call"} · {status}</p>
        {error && <p className="call-error" role="alert">{error}</p>}
        <div className="call-controls">
          <button
            className={`call-control${muted ? " control-active" : ""}`}
            aria-pressed={muted}
            aria-label={muted ? "Unmute microphone" : "Mute microphone"}
            onClick={() => void toggleMicrophone()}
            disabled={status !== "Connected"}
          >
            <CallIcon name="mic" /><span>{muted ? "Unmute" : "Mute"}</span>
          </button>
          <button
            className={`call-control${cameraOn ? " control-active" : ""}`}
            aria-pressed={cameraOn}
            aria-label={cameraOn ? "Turn camera off" : "Turn camera on"}
            onClick={() => void toggleCamera()}
            disabled={status !== "Connected"}
          >
            <CallIcon name="camera" /><span>{cameraOn ? "Camera on" : "Camera off"}</span>
          </button>
          <button
            className={`call-control${speakerMuted ? " control-active" : ""}`}
            aria-pressed={speakerMuted}
            aria-label={speakerMuted ? "Unmute speaker" : "Mute speaker"}
            onClick={toggleSpeaker}
          >
            <CallIcon name="volume" /><span>{speakerMuted ? "Unmute" : "Speaker"}</span>
          </button>
          <button className="hangup-button" aria-label="End call" onClick={onEnd}>
            <CallIcon name="phone" />
          </button>
        </div>
      </section>
    </div>
  );
}
