/**
 * Gestalt Characters for dnd5e: two classes at once, levelling together. Everything is in gestalt.mjs, the same file
 * the Mass Effect 5e and Delvebound modules carry; when this module is on, it runs the rules for all of them.
 */
import { registerGestalt } from "./gestalt.mjs";

Hooks.once("init", () => registerGestalt({ moduleId: "gestalt-dnd5e", prefix: "GESTALT" }));
