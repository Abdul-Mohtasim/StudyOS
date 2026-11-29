import { useEffect, useRef } from "react";
import { mountNewUserFlow } from "./engine";

// Thin React wrapper around the imperative new-user flow (app only).
export default function NewUserFlow({ onBack, register, google, invite, contacts, sendRequest, onFinish, guest, startAt, homeSetup }) {
  const hostRef = useRef(null);
  const cb = useRef({});
  cb.current = { onBack, register, google, invite, contacts, sendRequest, onFinish, guest, homeSetup };
  useEffect(() => {
    const api = mountNewUserFlow(hostRef.current, {
      onBack: () => cb.current.onBack?.(),
      register: (d) => cb.current.register(d),
      google: () => cb.current.google(),
      invite: () => cb.current.invite?.(),
      contacts: () => cb.current.contacts?.(),
      sendRequest: (id) => cb.current.sendRequest?.(id),
      onFinish: (d) => cb.current.onFinish?.(d),
      homeSetup: (profile) => cb.current.homeSetup?.(profile),
      guest: cb.current.guest ? (d) => cb.current.guest?.(d) : undefined,
      startAt,
    });
    return () => api.destroy();
  }, []);
  return <div ref={hostRef} />;
}
