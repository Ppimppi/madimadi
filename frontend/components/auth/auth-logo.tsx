import Link from "next/link";

export function AuthLogo({ href = "/" }: { href?: string }) {
  return (
    <Link className="madi-auth-logo" href={href} aria-label="마디마디 홈" />
  );
}
