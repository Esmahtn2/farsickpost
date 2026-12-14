/** Sağ üstte sabit duran katılım butonu. Şimdilik #join bölümüne gider. */
export default function JoinButton({ label }) {
  return (
    <a className="join-button" href="#join">
      {label}
    </a>
  );
}
