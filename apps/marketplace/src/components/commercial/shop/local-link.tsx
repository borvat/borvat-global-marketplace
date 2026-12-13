import { useContext, type MouseEvent, type ReactNode } from "react";
import { NavigationContext } from "./shop-context";
export function LocalLink({
  href,
  children,
  className,
  onNavigate,
  ...rest
}: {
  href: string;
  children: ReactNode;
  className?: string;
  "data-testid"?: string;
  "aria-label"?: string;
  "aria-current"?: "page";
  onNavigate?: () => void;
  title?: string;
  tabIndex?: number;
}) {
  const { navigate, anchorHref } = useContext(NavigationContext);
  return (
    <a
      {...rest}
      href={anchorHref ? anchorHref(href) : href}
      className={
        className ??
        "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4"
      }
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          return;
        event.preventDefault();
        onNavigate?.();
        navigate(href);
      }}
    >
      {children}
    </a>
  );
}
