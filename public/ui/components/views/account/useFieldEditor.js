// Phone version: the injector's own, which also says which stored value a field's draft belongs to.
import { useFieldEditor as injectors } from "./useFieldEditor.injector.js";

/** A field's draft -> the value it stands for. */
export const storedOf = new WeakMap();
export const useFieldEditor = (options) => {
    const editor = injectors(options);
    for (const field of options.fields) storedOf.set(editor.draftStates[field.key], field.valueState);
    return editor;
};
