import { BookOpen, Brush, Camera, Coffee, CookingPot, Crown, Droplets, Dumbbell, Flower2, Footprints, Guitar, HeartHandshake, MessageCircle, Moon, Music, Palette, PenLine, PersonStanding, Piano, Pill, Puzzle, Salad, Scissors, Sparkles, Sprout, type LucideIcon } from 'lucide-react';

export const HABIT_LUCIDE: Record<string, LucideIcon> = {
  '🧘': Flower2, '🏃': Footprints, '📚': BookOpen, '💧': Droplets, '🥗': Salad, '😴': Moon,
  '✍️': PenLine, '🎸': Guitar, '🧹': Brush, '🌱': Sprout, '💪': Dumbbell, '🙏': HeartHandshake,
  '🚶': PersonStanding, '🦷': Sparkles, '💊': Pill, '🎨': Palette, '🍳': CookingPot, '📷': Camera,
  '♟️': Crown, '💃': Music, '🧶': Scissors, '🧩': Puzzle, '🎹': Piano, '🗣️': MessageCircle,
  '🍵': Coffee, '☕': Coffee, '💃🏽': Music,
};
export const habitLucide = (emoji: string) => HABIT_LUCIDE[emoji] ?? Sparkles;
