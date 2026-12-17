import { useState } from 'react';
import { Check, FolderPlus, Search } from 'lucide-react';
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { isFolderId, MAX_FOLDER_NAME_LENGTH } from '@/lib/appFolders';
import type { HomeScreen } from '@/hooks/useHomeScreen';
import { cn } from '@/lib/utils';

export function HomeDock({ home, onSearch }: { home: HomeScreen; onSearch: () => void }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState('');
  const available = home.items.filter((id) => !isFolderId(id));
  const chosen = selected.filter((id) => available.includes(id));

  return (
    <div className="absolute bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-1/2 flex -translate-x-1/2 items-center rounded-full border border-white/25 bg-slate-950/45 p-1.5 text-sm font-medium whitespace-nowrap text-white shadow-xl backdrop-blur-xl">
      <button type="button" className="flex h-11 items-center gap-2 rounded-full px-4 hover:bg-white/15" onClick={onSearch}>
        <Search className="size-4" /> Search apps
      </button>
      <span className="h-5 w-px bg-white/25" />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger className="flex h-11 items-center gap-2 rounded-full px-4 hover:bg-white/15" onClick={() => {
          setName('');
          setSelected([]);
        }}>
          <FolderPlus className="size-4" /> New folder
        </DialogTrigger>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-sm">
          <DialogTitle>New folder</DialogTitle>
          <DialogDescription>
            {available.length < 2 ? 'Move apps out of an existing folder or add apps from the App Store first.' : 'Choose at least two apps. You can also drag one app onto another.'}
          </DialogDescription>
          <Input className="text-base" aria-label="Folder name" placeholder="Folder name" maxLength={MAX_FOLDER_NAME_LENGTH} value={name} onChange={(event) => setName(event.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            {available.map((id) => {
              const app = home.appsById.get(id);
              if (!app) return null;
              const checked = chosen.includes(id);
              return (
                <button key={id} type="button" aria-pressed={checked}
                  className={cn('flex min-h-12 items-center gap-2 rounded-xl border px-3 text-left text-sm', checked ? 'border-primary bg-primary/10' : 'hover:bg-muted')}
                  onClick={() => setSelected(checked ? chosen.filter((item) => item !== id) : [...chosen, id])}>
                  <app.icon className="size-4 shrink-0" />
                  {app.title}
                  {checked && <Check className="ml-auto size-4 shrink-0 text-primary" />}
                </button>
              );
            })}
          </div>
          <Button className="h-11" disabled={chosen.length < 2} onClick={() => {
            home.merge(chosen[1], chosen[0], chosen.slice(2), name);
            setOpen(false);
          }}>Create folder</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
