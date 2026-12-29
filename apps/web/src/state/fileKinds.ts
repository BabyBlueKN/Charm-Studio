/** The files the 3D Editor opens as shapes, and those that only go along with one (colours and pictures of an OBJ). */
export const SHAPE_FILE = /\.(stl|obj|glb|3mf|step|stp)$/i;
export const COMPANION_FILE = /\.(mtl|png|jpe?g|webp)$/i;
/** 3D models: one shape, that can be repaired and split. */
export const isModelFile = (name: string): boolean => /\.(glb|obj|stl)$/i.test(name);
/** A picture. Windows gives no kind for some of them (HEIC photos of a phone), so the ending of the name counts too. */
export const isPicture = (f: Pick<File, 'type' | 'name'>): boolean => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg|avif|hei[cf]|tiff?)$/i.test(f.name);
export const EDITOR_ACCEPT = '.wcad,application/json,.stl,.obj,.glb,.mtl,.png,.jpg,.jpeg,.webp,.3mf,.step,.stp';
export const MODEL_ACCEPT = '.glb,.obj,.stl';
