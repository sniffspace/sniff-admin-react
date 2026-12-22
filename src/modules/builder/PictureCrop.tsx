import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Crop, RotateCcw } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { PictureLoading } from './BuilderLoading';
import { Button } from '@/components/ui';
import { cropBounds, originalCrop } from './cropBounds';
import { cropSource } from './cropSource';
import styles from './PictureCrop.module.css';

type Props = { url:string; fileName?:string; disabled:boolean; apply:(file:File)=>void; limit?:number };
const ratios = [['Original',0],['Square',1],['Landscape',4/3],['Wide',16/9],['Banner',3],['Portrait',4/5],['Story',9/16]] as const;

/**
 * Frames an existing picture and passes a new, flattened copy to the normal upload control.
 *
 * @param props - Image address, upload availability, size limit in MB and the approved upload callback.
 * @returns The position control and its keyboard and touch accessible crop dialogue.
 */
export function PictureCrop({url,fileName,disabled,apply,limit=15}:Props) {
  const [open,setOpen] = useState(false);
  const [size,setSize] = useState({width:0,height:0});
  const [settings,setSettings] = useState(originalCrop);
  const [error,setError] = useState('');
  const [saving,setSaving] = useState(false);
  const [local,setLocal] = useState('');
  const image = useRef<HTMLImageElement>(null);
  const locked = useRef(false);
  const drag = useRef<{pointer:number;left:number;top:number;x:number;y:number} | null>(null);
  const area = cropBounds(size.width,size.height,settings);
  useEffect(()=>()=>{ if (local) URL.revokeObjectURL(local); },[local]);

  /**
   * Uses the uploaded file directly when the media host only allows display.
   *
   * @returns Nothing. Older pictures still use the existing remote preview.
   */
  const start = () => {
    const original = cropSource(url || fileName || '');
    if (original && typeof URL.createObjectURL === 'function') setLocal(URL.createObjectURL(original));
    setOpen(true);
  };

  const reset = () => {
    setSettings(originalCrop);
    if (size.width) setError('');
  };
  const close = () => {
    if (locked.current) return;
    setOpen(false);
    setLocal('');
    setError('');
    setSize({width:0,height:0});
    setSettings(originalCrop);
  };
  const move = (event:PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!area || !start || start.pointer !== event.pointerId) return;
    const frame = event.currentTarget.getBoundingClientRect();
    const dx = (event.clientX-start.left)*area.w/frame.width;
    const dy = (event.clientY-start.top)*area.h/frame.height;
    const clamp = (n:number) => Math.max(0,Math.min(100,Math.round(n)));
    setSettings({...settings,
      x:size.width===area.w ? 50 : clamp(start.x-dx*100/(size.width-area.w)),
      y:size.height===area.h ? 50 : clamp(start.y-dy*100/(size.height-area.h)),
    });
  };
  /**
   * Encodes an upright, bounded picture without replacing the source file.
   *
   * @returns Nothing. The existing upload flow reports server validation and progress.
   */
  const save = async () => {
    const source = image.current;
    if (!area || !source || !source.naturalWidth || disabled || locked.current) return;
    locked.current = true;
    setSaving(true);
    setError('');
    try {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1,4096/Math.max(area.w,area.h));
      canvas.width = Math.max(1,Math.round(area.w*scale));
      canvas.height = Math.max(1,Math.round(area.h*scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error();
      context.imageSmoothingQuality = 'high';
      context.drawImage(source,area.x,area.y,area.w,area.h,0,0,canvas.width,canvas.height);
      const blob = await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',0.93));
      if (!blob?.size) throw new Error();
      if (blob.size > limit * 1024 * 1024) {
        setError('The cropped copy exceeds '+limit+' MB. Choose a smaller area.');
        return;
      }
      if (!image.current?.isConnected) return;
      const file = new File([blob],blob.type==='image/webp' ? 'cropped-picture.webp' : 'cropped-picture.png',{type:blob.type});
      locked.current = false;
      close();
      apply(file);
    } catch {
      setError('This picture could not be cropped. Choose the original file from your device.');
    } finally {
      locked.current = false;
      setSaving(false);
    }
  };
  const changed = area && (area.w !== size.width || area.h !== size.height);
  return <>
    <Button size="sm" variant="secondary" icon={<Crop size={15} aria-hidden="true" />} disabled={disabled} onClick={start}>Position and crop</Button>
    <Modal open={open} size="lg" title="Position and crop" onClose={close} busy={saving}
      footer={<>
        <Button variant="ghost" disabled={saving} onClick={close}>Cancel</Button>
        <Button variant="primary" loading={saving} disabled={!changed || disabled || saving} onClick={()=>void save()}>Use cropped copy</Button>
      </>}>
      <div className={styles.tools}>
        <p>Choose a shape or zoom in, then drag the picture to position it. A cropped copy keeps the original file intact.</p>
        <div className={styles.stage} data-ready={area ? true : undefined}>
          <div className={styles.frame} style={area ? {aspectRatio:area.w/area.h,width:'min(100%, '+(38*area.w/area.h)+'vh)'} : undefined}
            onPointerDown={event=>{
              if (!area || event.button !== 0 || !event.isPrimary) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current={pointer:event.pointerId,left:event.clientX,top:event.clientY,x:settings.x,y:settings.y};
            }}
            onPointerMove={move} onLostPointerCapture={()=>{drag.current=null;}}>
            <img key={local || url} ref={image} crossOrigin="anonymous" src={local || url || undefined} draggable={false} alt="Crop preview"
              onLoad={event=>{
                const {naturalWidth:width,naturalHeight:height}=event.currentTarget;
                if (width*height>100000000) {setError('Choose a picture under 100 megapixels.');return;}
                setSize({width,height});
                setError('');
              }}
              onError={()=>setError('The picture is unavailable for cropping. Choose the original file from your device.')}
              style={area ? {width:(100*size.width/area.w)+'%',height:(100*size.height/area.h)+'%',left:(-100*area.x/area.w)+'%',top:(-100*area.y/area.h)+'%'} : {visibility:'hidden'}}/>
          </div>
          {!area && !error && (local || url) && <PictureLoading label="Loading crop preview" />}
          {!local && !url && <span>Choose a picture to start cropping.</span>}
        </div>
        {error && <p role="alert">{error}</p>}
        <label className={styles.file}>Choose a local picture
          <input type="file" accept="image/jpeg,image/png,image/webp" disabled={saving} onChange={event=>{
            const file=event.currentTarget.files?.[0];
            event.currentTarget.value='';
            if (!file) return;
            if (!['image/jpeg','image/png','image/webp'].includes(file.type) || !file.size || file.size>limit*1024*1024) {
              setError('Choose a JPG, PNG or WebP picture up to '+limit+' MB.');
              return;
            }
            setSize({width:0,height:0});
            setError('');
            setLocal(URL.createObjectURL(file));
            reset();
          }}/>
        </label>
        <div className={styles.ratios} role="group" aria-label="Crop shape">
          {ratios.map(([name,ratio])=><button key={name} type="button" disabled={saving} aria-pressed={settings.ratio===ratio}
            onClick={()=>setSettings({...settings,ratio})}>{name}</button>)}
        </div>
        {(['zoom','x','y'] as const).map(key=><label key={key} className={styles.slider}>
          {key==='zoom'?'Zoom':key==='x'?'Horizontal':'Vertical'}
          <input type="range" min={key==='zoom'?100:0} max={key==='zoom'?400:100} value={settings[key]}
            disabled={saving || !area || (key==='x' && area.w===size.width) || (key==='y' && area.h===size.height)}
            onChange={event=>setSettings({...settings,[key]:Number(event.currentTarget.value)})}/>
          <span>{settings[key]}%</span>
        </label>)}
        <div className={styles.info}>
          <Button variant="ghost" size="sm" icon={<RotateCcw size={15} aria-hidden="true"/>} disabled={saving} onClick={reset}>Reset</Button>
          {area && <span>Selected area {area.w} × {area.h} px</span>}
        </div>
      </div>
    </Modal>
  </>;
}
