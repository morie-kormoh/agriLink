import {
  BeanIcon,
  CarrotIcon,
  CoffeeIcon,
  DropletIcon,
  FlaskConicalIcon,
  HammerIcon,
  type LucideIcon,
  NutIcon,
  PackageIcon,
  SaladIcon,
  ShieldCheckIcon,
  SproutIcon,
  WheatIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  Sprout: SproutIcon,
  FlaskConical: FlaskConicalIcon,
  ShieldCheck: ShieldCheckIcon,
  Hammer: HammerIcon,
  Wheat: WheatIcon,
  Carrot: CarrotIcon,
  Bean: BeanIcon,
  Droplet: DropletIcon,
  Nut: NutIcon,
  Coffee: CoffeeIcon,
  Salad: SaladIcon,
  Package: PackageIcon,
};

/** Category icon by the name stored in MarketCategory.icon. */
export function CategoryIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICONS[name] ?? PackageIcon;
  return <Icon className={className} aria-hidden />;
}
