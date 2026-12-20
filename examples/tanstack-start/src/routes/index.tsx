import { createFileRoute } from "@tanstack/react-router";
import { Guide } from "example-shared";

export const Route = createFileRoute("/")({
  component: Guide,
});
