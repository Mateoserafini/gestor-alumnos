import {
  Atom,
  BookOpen,
  Brain,
  Calculator,
  Coins,
  Drama,
  Feather,
  FlaskConical,
  Globe,
  GraduationCap,
  Landmark,
  Languages,
  Laptop,
  Leaf,
  Microscope,
  Music,
  NotebookPen,
  Palette,
  Ruler,
  Scale,
  Sprout,
  Star,
  Volleyball,
  Wrench,
} from 'lucide-react';

/** Catálogo fijo de íconos de curso. `id` es lo que se guarda en `courses.icon`. */
export const COURSE_ICONS = [
  { id: 'graduation-cap', label: 'General', Icon: GraduationCap },
  { id: 'calculator', label: 'Matemática', Icon: Calculator },
  { id: 'ruler', label: 'Geometría', Icon: Ruler },
  { id: 'book-open', label: 'Lengua', Icon: BookOpen },
  { id: 'feather', label: 'Literatura', Icon: Feather },
  { id: 'languages', label: 'Idiomas', Icon: Languages },
  { id: 'landmark', label: 'Historia', Icon: Landmark },
  { id: 'globe', label: 'Geografía', Icon: Globe },
  { id: 'leaf', label: 'Biología', Icon: Leaf },
  { id: 'microscope', label: 'Ciencias', Icon: Microscope },
  { id: 'flask', label: 'Química', Icon: FlaskConical },
  { id: 'atom', label: 'Física', Icon: Atom },
  { id: 'laptop', label: 'Informática', Icon: Laptop },
  { id: 'wrench', label: 'Tecnología', Icon: Wrench },
  { id: 'palette', label: 'Plástica', Icon: Palette },
  { id: 'music', label: 'Música', Icon: Music },
  { id: 'volleyball', label: 'Educación física', Icon: Volleyball },
  { id: 'drama', label: 'Teatro', Icon: Drama },
  { id: 'scale', label: 'Ciudadanía', Icon: Scale },
  { id: 'brain', label: 'Filosofía y psicología', Icon: Brain },
  { id: 'coins', label: 'Economía', Icon: Coins },
  { id: 'notebook', label: 'Cuaderno', Icon: NotebookPen },
  { id: 'star', label: 'Estrella', Icon: Star },
  { id: 'sprout', label: 'Brote', Icon: Sprout },
] as const;

/** Un ícono que no está en el catálogo se dibuja con el genérico. */
export function courseIcon(id: string) {
  return (COURSE_ICONS.find((entry) => entry.id === id) ?? COURSE_ICONS[0]).Icon;
}
