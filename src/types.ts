import type { Context } from "grammy";
import type { Services } from "./services";

// Our Context: the normal grammY Context plus the services (exchange rates, ...) created at startup.
export type MyContext = Context & { services: Services };