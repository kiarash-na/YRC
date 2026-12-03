"use client";

import type { ComponentProps } from "react";

/**
 * A <select> in the members list's GET form that applies itself on change.
 * Without JS, the form's Search button submits it.
 */
export function AdminMemberSortSelect(props: Omit<ComponentProps<"select">, "onChange">) {
  return <select {...props} onChange={(event) => event.currentTarget.form?.requestSubmit()} />;
}
