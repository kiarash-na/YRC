import Link from "next/link";

import { Button } from "@/components/ui/button";

/**
 * Where "Join YRC" goes: the member area. Signed-out visitors land on the
 * login/sign-up page; signed-in members go on to their profile.
 */
export const JOIN_YRC_HREF = "/login";

interface JoinYrcButtonProps {
  children?: React.ReactNode;
  className?: string;
  size?: React.ComponentProps<typeof Button>["size"];
}

/**
 * Primary "Join YRC" CTA — links to the member sign-up (JOIN_YRC_HREF).
 * Uses the default black primary button style.
 */
const JoinYrcButton = ({
  children = "Join YRC",
  className,
  size = "lg",
}: JoinYrcButtonProps) => {
  return (
    <Button
      size={size}
      className={className}
      render={<Link href={JOIN_YRC_HREF} />}
      nativeButton={false}
    >
      {children}
    </Button>
  );
};

export { JoinYrcButton };
