// Plain one-colour icons for the web pages and shared React screens (they take the colour of the text around them).
import { createElement } from "react";

const DATA = {"ArrowRight":["#2e9bfe",["M 22.4 48 h 51.2","M 54.4 28.8 l 19.2 19.2 -19.2 19.2"]],"Atom":["#8251fe",["M 48 48 h 0.32","M 19.2 48 a 28.8 11.52 0 1 0 57.6 0 a 28.8 11.52 0 1 0 -57.6 0","M 36.48 48 a 11.52 28.8 0 1 0 23.04 0 a 11.52 28.8 0 1 0 -23.04 0"]],"Banknote":["#10e36c",["M 19.2 32 h 57.6 v 32 H 19.2 z","M 41.6 48 a 6.4 6.4 0 1 0 12.8 0 a 6.4 6.4 0 1 0 -12.8 0","M 30.4 48 h 0.32","M 65.6 48 h 0.32"]],"Bell":["#fac400",["M 28.8 38.4 a 19.2 19.2 0 0 1 38.4 0 c 0 19.2 8 24 8 24 h -54.4 S 28.8 57.6 28.8 38.4 z","M 41.6 73.6 a 7.04 7.04 0 0 0 12.8 0"]],"Bold":["#5b6cff",["M 32 22.4 h 19.2 a 12.8 12.8 0 0 1 0 25.6 H 32 z","M 32 48 h 22.4 a 12.8 12.8 0 0 1 0 25.6 H 32 z"]],"BookMarked":["#fe1387",["M 25.6 24 A 8 8 0 0 1 33.6 16 H 70.4 v 51.2 H 33.6 A 8 8 0 0 0 25.6 75.2 z","M 25.6 75.2 A 8 8 0 0 0 33.6 83.2 H 70.4 v -16","M 41.6 16 v 25.6 l 6.4 -4.8 6.4 4.8 V 16"]],"BookOpen":["#10cfe3",["M 48 30.4 C 41.6 24.64 32 22.4 20.8 22.4 v 41.6 c 11.2 0 20.8 2.24 27.2 8","M 48 30.4 C 54.4 24.64 64 22.4 75.2 22.4 v 41.6 c -11.2 0 -20.8 2.24 -27.2 8","M 48 30.4 v 41.6"]],"Brain":["#ec4899",["M 48 24 v 48","M 48 30.4 A 10.24 10.24 0 0 0 27.52 28.8 10.88 10.88 0 0 0 22.4 42.24 10.88 10.88 0 0 0 25.6 56.96 10.24 10.24 0 0 0 37.76 70.4 10.24 10.24 0 0 0 48 65.6","M 48 30.4 A 10.24 10.24 0 0 1 68.48 28.8 10.88 10.88 0 0 1 73.6 42.24 10.88 10.88 0 0 1 70.4 56.96 10.24 10.24 0 0 1 58.24 70.4 10.24 10.24 0 0 1 48 65.6"]],"Calculator":["#14b8a6",["M 28.8 19.2 h 38.4 a 3.2 3.2 0 0 1 3.2 3.2 v 51.2 a 3.2 3.2 0 0 1 -3.2 3.2 H 28.8 a 3.2 3.2 0 0 1 -3.2 -3.2 V 22.4 a 3.2 3.2 0 0 1 3.2 -3.2 z","M 36.8 33.6 h 22.4","M 36.8 48 h 0.32","M 48 48 h 0.32","M 59.2 48 h 0.32","M 36.8 60.8 h 0.32","M 48 60.8 h 0.32","M 59.2 60.8 h 0.32"]],"CalendarClock":["#ff6b3d",["M 73.6 44.8 V 28.8 a 6.4 6.4 0 0 0 -6.4 -6.4 H 28.8 a 6.4 6.4 0 0 0 -6.4 6.4 v 38.4 a 6.4 6.4 0 0 0 6.4 6.4 h 16","M 35.2 17.6 v 9.6","M 60.8 17.6 v 9.6","M 22.4 40 h 51.2","M 64 56 v 9.6 l 6.4 3.84","M 52.8 65.6 a 11.2 11.2 0 1 0 22.4 0 a 11.2 11.2 0 1 0 -22.4 0"]],"CalendarDays":["#ff6b3d",["M 28.8 22.4 h 38.4 a 6.4 6.4 0 0 1 6.4 6.4 v 38.4 a 6.4 6.4 0 0 1 -6.4 6.4 H 28.8 a 6.4 6.4 0 0 1 -6.4 -6.4 V 28.8 a 6.4 6.4 0 0 1 6.4 -6.4 z","M 35.2 17.6 v 9.6","M 60.8 17.6 v 9.6","M 22.4 40 h 51.2","M 36.8 52.8 h 0.32","M 48 52.8 h 0.32","M 59.2 52.8 h 0.32","M 36.8 63.36 h 0.32","M 48 63.36 h 0.32"]],"ChartNoAxesCombined":["#2e9bfe",["M 25.6 73.6 v -19.2","M 48 73.6 V 28.8","M 70.4 73.6 v -28.8"]],"Check":["#24e062",["M 27.2 49.6 l 14.4 14.4 L 68.8 33.6"]],"ChevronDown":["#2e9bfe",["M 28.8 38.4 l 19.2 19.2 19.2 -19.2"]],"ChevronLeft":["#2e9bfe",["M 57.6 25.6 l -22.4 22.4 22.4 22.4"]],"ChevronRight":["#2e9bfe",["M 38.4 25.6 l 22.4 22.4 -22.4 22.4"]],"CircleHelp":["#8251fe",["M 19.2 48 a 28.8 28.8 0 1 0 57.6 0 a 28.8 28.8 0 1 0 -57.6 0","M 40 40 a 8.32 8.32 0 0 1 16 2.56 c 0 5.44 -8 6.4 -8 11.84","M 48 64.64 h 0.32"]],"Clock3":["#8251fe",["M 19.2 48 a 28.8 28.8 0 1 0 57.6 0 a 28.8 28.8 0 1 0 -57.6 0","M 48 33.6 V 48 l 9.6 6.4"]],"Coffee":["#ff9f1a",["M 22.4 38.4 h 38.4 v 19.2 a 12.8 12.8 0 0 1 -12.8 12.8 H 35.2 a 12.8 12.8 0 0 1 -12.8 -12.8 z","M 60.8 43.2 h 4.8 a 8 8 0 0 1 0 16 H 60.8","M 35.2 20.8 v 8","M 48 20.8 v 8"]],"Dna":["#10e36c",["M 32 19.2 c 0 19.2 32 19.2 32 38.4 s -1.6 16 -1.6 19.2","M 64 19.2 c 0 19.2 -32 19.2 -32 38.4 0 4.8 0.64 12.8 1.6 19.2","M 36.8 32.64 h 22.4","M 36.8 63.36 h 22.4"]],"Dumbbell":["#f43f5e",["M 30.4 30.4 v 35.2","M 65.6 30.4 v 35.2","M 20.8 38.4 v 19.2","M 75.2 38.4 v 19.2","M 30.4 48 h 35.2"]],"Eye":["#2e9bfe",["M 16 48 s 12.16 -22.4 32 -22.4 32 22.4 32 22.4 -12.16 22.4 -32 22.4 S 16 48 16 48 z","M 40 48 a 8 8 0 1 0 16 0 a 8 8 0 1 0 -16 0"]],"EyeOff":["#2e9bfe",["M 19.2 19.2 l 57.6 57.6","M 43.52 26.24 A 30.72 30.72 0 0 1 48 25.6 c 19.84 0 32 22.4 32 22.4 a 54.4 54.4 0 0 1 -9.6 12.16","M 30.08 31.04 C 21.12 36.8 16 48 16 48 s 12.16 22.4 32 22.4 a 30.4 30.4 0 0 0 14.4 -3.84"]],"Feather":["#14b8a6",["M 73.6 22.4 c -19.2 0 -38.4 11.2 -38.4 32 v 12.8 l 8 -8 C 62.4 59.2 73.6 48 73.6 22.4 z","M 22.4 76.8 l 20.8 -20.8"]],"FileText":["#5b6cff",["M 28.8 19.2 h 25.6 l 16 16 v 38.4 a 3.2 3.2 0 0 1 -3.2 3.2 H 28.8 a 3.2 3.2 0 0 1 -3.2 -3.2 V 22.4 a 3.2 3.2 0 0 1 3.2 -3.2 z","M 54.4 19.2 v 16 h 16","M 36.8 51.2 h 22.4","M 36.8 64 h 16"]],"Flag":["#d946ef",["M 25.6 76.8 V 22.4","M 25.6 22.4 h 41.6 l -8 14.4 L 67.2 51.2 H 25.6"]],"FlaskConical":["#ec4899",["M 40 19.2 h 16","M 41.6 19.2 v 19.2 L 24 68.8 A 5.76 5.76 0 0 0 28.8 76.8 h 38.4 a 5.76 5.76 0 0 0 4.8 -8 L 54.4 38.4 V 19.2","M 33.6 56 h 28.8"]],"Globe":["#10cfe3",["M 19.2 48 a 28.8 28.8 0 1 0 57.6 0 a 28.8 28.8 0 1 0 -57.6 0","M 20.8 48 h 54.4","M 48 19.2 c 8.32 8 12.16 17.6 12.16 28.8 s -3.84 20.8 -12.16 28.8 c -8.32 -8 -12.16 -17.6 -12.16 -28.8 S 39.68 27.2 48 19.2 z"]],"GraduationCap":["#8251fe",["M 16 40 l 32 -16 32 16 -32 16 z","M 28.8 47.04 V 60.8 c 0 4.48 8.64 9.6 19.2 9.6 s 19.2 -5.12 19.2 -9.6 v -13.76","M 80 40 V 57.6"]],"Hash":["#84cc16",["M 25.6 38.4 h 48","M 22.4 57.6 h 48","M 41.6 20.8 L 35.2 75.2","M 60.8 20.8 l -6.4 54.4"]],"Hourglass":["#ff9f1a",["M 28.8 19.2 h 38.4","M 28.8 76.8 h 38.4","M 32 19.2 c 0 16 9.6 20.8 16 28.8 -6.4 8 -16 12.8 -16 28.8","M 64 19.2 c 0 16 -9.6 20.8 -16 28.8 6.4 8 16 12.8 16 28.8"]],"Italic":["#5b6cff",["M 41.6 22.4 h 25.6","M 28.8 73.6 h 25.6","M 57.6 22.4 L 38.4 73.6"]],"Landmark":["#ff6b3d",["M 19.2 76.8 h 57.6","M 22.4 41.6 l 25.6 -19.2 25.6 19.2","M 28.8 44.8 v 22.4","M 41.6 44.8 v 22.4","M 54.4 44.8 v 22.4","M 67.2 44.8 v 22.4","M 22.4 76.8 v -9.6 h 51.2 v 9.6"]],"Languages":["#2e9bfe",["M 22.4 28.8 h 28.8","M 36.8 22.4 v 6.4","M 30.4 28.8 c 0.96 9.6 6.4 17.6 14.4 22.4","M 44.8 28.8 c -1.6 9.6 -8.96 18.24 -19.2 24","M 49.6 73.6 l 13.44 -30.4 13.76 30.4","M 54.4 64 h 17.6"]],"Laptop":["#14b8a6",["M 25.6 25.6 h 44.8 a 3.2 3.2 0 0 1 3.2 3.2 v 28.8 H 22.4 V 28.8 a 3.2 3.2 0 0 1 3.2 -3.2 z","M 16 70.4 h 64"]],"LayoutDashboard":["#5b6cff",["M 22.4 22.4 h 22.4 v 25.6 H 22.4 z","M 51.2 22.4 h 22.4 v 12.8 h -22.4 z","M 51.2 44.8 h 22.4 v 28.8 h -22.4 z","M 22.4 57.6 h 22.4 v 16 H 22.4 z"]],"List":["#5b6cff",["M 36.8 30.4 H 73.6","M 36.8 48 H 73.6","M 36.8 65.6 H 73.6","M 22.4 30.4 h 0.32","M 22.4 48 h 0.32","M 22.4 65.6 h 0.32"]],"ListChecks":["#10e36c",["M 44.8 30.4 h 28.8","M 44.8 48 h 28.8","M 44.8 65.6 h 28.8","M 20.8 30.4 l 4.8 4.8 L 35.2 25.6","M 20.8 65.6 l 4.8 4.8 L 35.2 60.8"]],"Loader2":["#2e9bfe",["M 75.2 48 a 27.2 27.2 0 1 1 -14.4 -24"]],"Lock":["#ff9f1a",["M 27.2 44.8 h 41.6 a 3.2 3.2 0 0 1 3.2 3.2 v 25.6 a 3.2 3.2 0 0 1 -3.2 3.2 h -41.6 a 3.2 3.2 0 0 1 -3.2 -3.2 v -25.6 a 3.2 3.2 0 0 1 3.2 -3.2 z","M 35.2 44.8 V 35.2 a 12.8 12.8 0 0 1 25.6 0 v 9.6"]],"LogOut":["#f43f5e",["M 40 22.4 H 28.8 a 6.4 6.4 0 0 0 -6.4 6.4 v 38.4 a 6.4 6.4 0 0 0 6.4 6.4 h 11.2","M 57.6 35.2 l 14.4 12.8 -14.4 12.8","M 72 48 H 40"]],"Mail":["#2e9bfe",["M 22.4 27.2 h 51.2 a 3.2 3.2 0 0 1 3.2 3.2 v 35.2 a 3.2 3.2 0 0 1 -3.2 3.2 H 22.4 a 3.2 3.2 0 0 1 -3.2 -3.2 v -35.2 a 3.2 3.2 0 0 1 3.2 -3.2 z","M 20.8 33.6 l 27.2 19.2 27.2 -19.2"]],"Menu":["#5b6cff",["M 22.4 32 h 51.2","M 22.4 48 h 51.2","M 22.4 64 h 51.2"]],"Microscope":["#8251fe",["M 28.8 76.8 h 38.4","M 38.4 76.8 c 0 -6.4 3.2 -9.6 9.6 -9.6 a 16 16 0 0 0 0 -32","M 35.2 24 l 12.8 6.4","M 32 32 l -3.84 7.68","M 40 36.16 l -3.2 6.4","M 48 19.2 l 9.6 4.8 -9.6 19.2 -9.6 -4.8 z"]],"Minus":["#f43f5e",["M 25.6 48 h 44.8"]],"Moon":["#8251fe",["M 73.6 56 A 27.2 27.2 0 0 1 40 22.4 27.2 27.2 0 1 0 73.6 56 z"]],"Music":["#ec4899",["M 38.4 67.2 V 25.6 l 35.2 -6.4 v 41.6","M 20.8 67.2 a 8 8 0 1 0 16 0 a 8 8 0 1 0 -16 0","M 56 60.8 a 8 8 0 1 0 16 0 a 8 8 0 1 0 -16 0"]],"NotebookText":["#ff9f1a",["M 30.4 19.2 h 35.2 a 3.2 3.2 0 0 1 3.2 3.2 v 51.2 a 3.2 3.2 0 0 1 -3.2 3.2 h -35.2 a 3.2 3.2 0 0 1 -3.2 -3.2 V 22.4 a 3.2 3.2 0 0 1 3.2 -3.2 z","M 17.6 33.6 h 9.6","M 17.6 48 h 9.6","M 17.6 62.4 h 9.6","M 40 35.2 h 16","M 40 48 h 16"]],"Palette":["#d946ef",["M 48 19.2 a 28.8 28.8 0 1 0 0 57.6 c 4.8 0 6.4 -3.2 4.8 -6.4 -1.92 -3.84 0.64 -8 4.8 -8 H 64 a 12.8 12.8 0 0 0 12.8 -12.8 C 76.8 30.4 64 19.2 48 19.2 z","M 33.6 46.4 h 0.32","M 41.6 33.6 h 0.32","M 56 33.6 h 0.32"]],"Pause":["#ff9f1a",["M 36.8 25.6 v 44.8","M 59.2 25.6 v 44.8"]],"Pencil":["#ff6b3d",["M 62.4 20.8 a 6.72 6.72 0 0 1 9.6 9.6 L 33.6 68.8 19.2 73.6 l 4.8 -14.4 z","M 56 27.2 l 9.6 9.6"]],"Pin":["#f43f5e",["M 48 64 v 16","M 38.4 22.4 h 19.2 l -3.2 19.2 11.2 11.2 V 57.6 h -35.2 v -4.8 L 41.6 41.6 z"]],"Play":["#24e062",["M 32 24 v 48 l 38.4 -24 z"]],"Plus":["#10e36c",["M 48 25.6 v 44.8","M 25.6 48 h 44.8"]],"Quote":["#5b6cff",["M 24 65.6 c 0 -12.8 3.2 -22.4 12.8 -30.4","M 24 49.6 h 12.8 v 19.2 h -12.8 z","M 52.8 65.6 c 0 -12.8 3.2 -22.4 12.8 -30.4","M 52.8 49.6 h 12.8 v 19.2 h -12.8 z"]],"RefreshCw":["#14b8a6",["M 73.6 44.8 A 25.6 25.6 0 0 0 28.8 28.8 L 22.4 36.8","M 22.4 22.4 v 14.4 h 14.4","M 22.4 51.2 a 25.6 25.6 0 0 0 44.8 16 l 6.4 -8","M 73.6 73.6 v -14.4 h -14.4"]],"RotateCcw":["#8251fe",["M 22.4 48 a 25.6 25.6 0 1 0 8 -18.56 L 22.4 36.8","M 22.4 22.4 v 14.4 h 14.4"]],"Save":["#2e9bfe",["M 25.6 19.2 h 35.2 l 12.8 12.8 v 41.6 a 3.2 3.2 0 0 1 -3.2 3.2 H 25.6 a 3.2 3.2 0 0 1 -3.2 -3.2 V 22.4 a 3.2 3.2 0 0 1 3.2 -3.2 z","M 35.2 19.2 v 16 h 22.4 V 19.2","M 33.6 76.8 v -22.4 h 28.8 v 22.4"]],"Scale":["#ff9f1a",["M 48 19.2 v 57.6","M 32 76.8 h 32","M 25.6 28.8 h 44.8","M 25.6 28.8 l -9.6 22.4 a 9.6 9.6 0 0 0 19.2 0 z","M 70.4 28.8 l -9.6 22.4 a 9.6 9.6 0 0 0 19.2 0 z"]],"Search":["#10cfe3",["M 20.8 44.8 a 24 24 0 1 0 48 0 a 24 24 0 1 0 -48 0","M 62.4 62.4 L 76.8 76.8"]],"Send":["#2e9bfe",["M 76.8 19.2 L 43.2 52.8","M 76.8 19.2 l -20.8 57.6 -12.8 -24 L 19.2 40 z"]],"Settings":["#5b6cff",["M 38.4 48 a 9.6 9.6 0 1 0 19.2 0 a 9.6 9.6 0 1 0 -19.2 0","M 48 18.56 l 4.8 7.04 8.32 -2.24 2.88 8 8.32 2.88 -2.24 8.32 7.04 4.8 -7.04 4.8 2.24 8.32 -8.32 2.88 -2.88 8 -8.32 -2.24 L 48 77.44 l -4.8 -7.04 -8.32 2.24 -2.88 -8 -8.32 -2.88 2.24 -8.32 L 18.88 48 l 7.04 -4.8 -2.24 -8.32 8.32 -2.88 2.88 -8 8.32 2.24 z"]],"SlidersHorizontal":["#5b6cff",["M 19.2 32 h 32","M 64 32 h 12.8","M 19.2 64 h 12.8","M 44.8 64 h 32","M 51.2 32 a 6.4 6.4 0 1 0 12.8 0 a 6.4 6.4 0 1 0 -12.8 0","M 32 64 a 6.4 6.4 0 1 0 12.8 0 a 6.4 6.4 0 1 0 -12.8 0"]],"Smartphone":["#14b8a6",["M 33.6 17.6 h 28.8 a 3.2 3.2 0 0 1 3.2 3.2 v 54.4 a 3.2 3.2 0 0 1 -3.2 3.2 h -28.8 a 3.2 3.2 0 0 1 -3.2 -3.2 v -54.4 a 3.2 3.2 0 0 1 3.2 -3.2 z","M 48 67.2 h 0.32"]],"Sparkles":["#fac400",["M 41.6 22.4 l 5.76 16.64 L 64 44.8 l -16.64 5.76 L 41.6 67.2 l -5.76 -16.64 L 19.2 44.8 l 16.64 -5.76 z","M 68.8 20.8 v 12.8","M 62.4 27.2 h 12.8","M 67.2 59.2 v 12.8","M 60.8 65.6 h 12.8"]],"Sun":["#fac400",["M 35.2 48 a 12.8 12.8 0 1 0 25.6 0 a 12.8 12.8 0 1 0 -25.6 0","M 48 17.6 v 6.4","M 48 72 v 6.4","M 24 24 l 4.48 4.48","M 67.52 67.52 l 4.48 4.48","M 17.6 48 h 6.4","M 72 48 h 6.4","M 24 72 l 4.48 -4.48","M 67.52 28.48 l 4.48 -4.48"]],"Target":["#f43f5e",["M 19.2 48 a 28.8 28.8 0 1 0 57.6 0 a 28.8 28.8 0 1 0 -57.6 0","M 32 48 a 16 16 0 1 0 32 0 a 16 16 0 1 0 -32 0","M 46.4 48 h 3.2"]],"Timer":["#ff6b3d",["M 41.6 17.6 h 12.8","M 48 52.8 l 9.6 -9.6","M 24 54.4 a 24 24 0 1 0 48 0 a 24 24 0 1 0 -48 0"]],"Trash2":["#f43f5e",["M 22.4 32 h 51.2","M 38.4 32 V 22.4 h 19.2 v 9.6","M 28.8 32 l 3.2 41.6 h 32 l 3.2 -41.6","M 41.6 44.8 v 16","M 54.4 44.8 v 16"]],"TrendingDown":["#f43f5e",["M 19.2 32 l 20.8 20.8 12.8 -12.8 L 76.8 64","M 57.6 64 h 19.2 v -19.2"]],"TrendingUp":["#24e062",["M 19.2 64 l 20.8 -20.8 12.8 12.8 L 76.8 32","M 57.6 32 h 19.2 v 19.2"]],"TriangleAlert":["#ff6b3d",["M 48 20.8 l 30.4 52.8 h -60.8 z","M 48 41.6 v 14.4","M 48 64.96 h 0.32"]],"Trophy":["#fac400",["M 32 22.4 h 32 v 16 a 16 16 0 0 1 -32 0 z","M 32 28.8 H 22.4 a 9.6 9.6 0 0 0 9.6 14.4","M 64 28.8 h 9.6 a 9.6 9.6 0 0 1 -9.6 14.4","M 48 54.4 v 12.8","M 36.8 76.8 h 22.4","M 40 67.2 h 16"]],"User":["#ec4899",["M 35.2 35.2 a 12.8 12.8 0 1 0 25.6 0 a 12.8 12.8 0 1 0 -25.6 0","M 24 76.8 c 1.92 -12.8 10.88 -19.2 24 -19.2 s 22.08 6.4 24 19.2"]],"UserPlus":["#ec4899",["M 25.6 35.2 a 12.8 12.8 0 1 0 25.6 0 a 12.8 12.8 0 1 0 -25.6 0","M 16 76.8 c 1.92 -12.8 9.6 -19.2 22.4 -19.2 6.4 0 11.84 1.6 15.36 4.8","M 70.4 35.2 v 22.4","M 59.2 46.4 h 22.4"]],"Wifi":["#14b8a6",["M 17.6 38.4 a 48 48 0 0 1 60.8 0","M 27.2 49.6 a 33.6 33.6 0 0 1 41.6 0","M 38.4 60.8 a 16 16 0 0 1 19.2 0","M 48 72 h 0.32"]],"WifiOff":["#94a3b8",["M 19.2 19.2 l 57.6 57.6","M 17.6 38.4 a 48 48 0 0 1 12.8 -7.68","M 41.6 26.24 A 48 48 0 0 1 78.4 38.4","M 36.8 50.24 a 33.6 33.6 0 0 1 6.4 -3.52","M 57.6 49.6 a 33.6 33.6 0 0 1 11.2 4.8","M 38.4 60.8 a 16 16 0 0 1 19.2 0","M 48 72 h 0.32"]],"X":["#f43f5e",["M 28.8 28.8 l 38.4 38.4","M 67.2 28.8 L 28.8 67.2"]],"Zap":["#fac400",["M 51.2 17.6 L 24 52.8 H 44.8 L 41.6 78.4 72 41.6 H 51.2 z"]]};

const make = (name) => {
  const paths = DATA[name][1];
  const Icon = ({ size = 24, className, style, ...rest }) =>
    createElement(
      "svg",
      { viewBox: "0 0 96 96", width: size, height: size, className, style: { flex: "none", ...style }, "aria-hidden": rest["aria-hidden"] ?? true, focusable: "false", fill: "none", stroke: "currentColor", strokeWidth: 8, strokeLinecap: "round", strokeLinejoin: "round" },
      ...paths.map((d, i) => createElement("path", { key: i, d })),
    );
  Icon.displayName = name;
  return Icon;
};

export const ArrowRight = make("ArrowRight");
export const Atom = make("Atom");
export const Banknote = make("Banknote");
export const Bell = make("Bell");
export const Bold = make("Bold");
export const BookMarked = make("BookMarked");
export const BookOpen = make("BookOpen");
export const Brain = make("Brain");
export const Calculator = make("Calculator");
export const CalendarClock = make("CalendarClock");
export const CalendarDays = make("CalendarDays");
export const ChartNoAxesCombined = make("ChartNoAxesCombined");
export const Check = make("Check");
export const ChevronDown = make("ChevronDown");
export const ChevronLeft = make("ChevronLeft");
export const ChevronRight = make("ChevronRight");
export const CircleHelp = make("CircleHelp");
export const Clock3 = make("Clock3");
export const Coffee = make("Coffee");
export const Dna = make("Dna");
export const Dumbbell = make("Dumbbell");
export const Eye = make("Eye");
export const EyeOff = make("EyeOff");
export const Feather = make("Feather");
export const FileText = make("FileText");
export const Flag = make("Flag");
export const FlaskConical = make("FlaskConical");
export const Globe = make("Globe");
export const GraduationCap = make("GraduationCap");
export const Hash = make("Hash");
export const Hourglass = make("Hourglass");
export const Italic = make("Italic");
export const Landmark = make("Landmark");
export const Languages = make("Languages");
export const Laptop = make("Laptop");
export const LayoutDashboard = make("LayoutDashboard");
export const List = make("List");
export const ListChecks = make("ListChecks");
export const Loader2 = make("Loader2");
export const Lock = make("Lock");
export const LogOut = make("LogOut");
export const Mail = make("Mail");
export const Menu = make("Menu");
export const Microscope = make("Microscope");
export const Minus = make("Minus");
export const Moon = make("Moon");
export const Music = make("Music");
export const NotebookText = make("NotebookText");
export const Palette = make("Palette");
export const Pause = make("Pause");
export const Pencil = make("Pencil");
export const Pin = make("Pin");
export const Play = make("Play");
export const Plus = make("Plus");
export const Quote = make("Quote");
export const RefreshCw = make("RefreshCw");
export const RotateCcw = make("RotateCcw");
export const Save = make("Save");
export const Scale = make("Scale");
export const Search = make("Search");
export const Send = make("Send");
export const Settings = make("Settings");
export const SlidersHorizontal = make("SlidersHorizontal");
export const Smartphone = make("Smartphone");
export const Sparkles = make("Sparkles");
export const Sun = make("Sun");
export const Target = make("Target");
export const Timer = make("Timer");
export const Trash2 = make("Trash2");
export const TrendingDown = make("TrendingDown");
export const TrendingUp = make("TrendingUp");
export const TriangleAlert = make("TriangleAlert");
export const Trophy = make("Trophy");
export const User = make("User");
export const UserPlus = make("UserPlus");
export const Wifi = make("Wifi");
export const WifiOff = make("WifiOff");
export const X = make("X");
export const Zap = make("Zap");
