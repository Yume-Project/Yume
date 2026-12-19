import { useState } from "react";

export default function Avatar({
  name,
  avatarKey,
}: {
  name: string;
  avatarKey?: string | null;
}) {
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase("vi-VN");
  return (
    <span className="editorial-avatar" aria-hidden="true">
      {avatarKey && failedKey !== avatarKey ? (
        <img
          src={`/uploads/${avatarKey}`}
          alt=""
          width={36}
          height={36}
          onError={() => setFailedKey(avatarKey)}
        />
      ) : (
        initial || (
          <img src="/default-avatar.svg" alt="" width={36} height={36} />
        )
      )}
    </span>
  );
}
