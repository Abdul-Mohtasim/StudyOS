import { useEffect, useRef } from "react";
import { mountNewUserFlow } from "./engine";

// Thin React wrapper around the imperative new-user flow (app only).
export default function NewUserFlow({ onBack, register, google, invite, contacts, sendRequest, onFinish, guest, startAt, onIntroDone }) {
  const hostRef = useRef(null);
  const cb = useRef({});
  cb.current = { onBack, register, google, invite, contacts, sendRequest, onFinish, guest, onIntroDone };
  useEffect(() => {
    const api = mountNewUserFlow(hostRef.current, {
      onBack: () => cb.current.onBack?.(),
      register: (d) => cb.current.register(d),
      google: () => cb.current.google(),
      invite: () => cb.current.invite?.(),
      contacts: () => cb.current.contacts?.(),
      sendRequest: (id) => cb.current.sendRequest?.(id),
      onFinish: (d) => cb.current.onFinish?.(d),
      guest: cb.current.guest ? (d) => cb.current.guest?.(d) : undefined,
      onIntroDone: (d) => cb.current.onIntroDone?.(d),
      startAt,
    });
    // Android Back inside the sign-up steps: press the flow's own Back button.
    window.__flowBack = () => {
      const b = hostRef.current && hostRef.current.querySelector('button[data-a="back"]');
      if (b && b.offsetParent !== null) { b.click(); return true; }
      return false;
    };
    return () => { delete window.__flowBack; api.destroy(); };
  }, []);
  return <div ref={hostRef} />;
}
