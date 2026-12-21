import type { ComponentProps } from "react";
import "./TextField.css";

export function TextField(props: ComponentProps<"input">) {
   return <input {...props} className="text-field" />;
}
