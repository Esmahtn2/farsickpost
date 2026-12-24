import '../styles/logo.css';

/** Yazı logosu: "Sent by Iris" ve kırmızı nokta. Renk ve boy, bulunduğu yerden gelir. */
export default function Logo({ className = '' }) {
  return (
    <span className={`logo ${className}`.trim()} lang="en">
      Sent by Iris<span className="logo__dot" aria-hidden="true">.</span>
    </span>
  );
}
