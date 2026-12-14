import {createContext,useContext,useId,useRef,useState} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {MediaGallery} from './MediaGallery';
import {ImagePlus, Images, Upload} from 'lucide-react';
import {Button} from '@/components/ui';
import {http} from '@/lib/http';
import {UploadProgress} from './UploadProgress';
import styles from './DesignTools.module.css';

interface Picture {id:number;url:string;width:number;height:number;title:string;alt_text:string}
export const PictureBase=createContext<string|null>(null);

/** Uploads a file once and returns the media record shared by the editor and visitor app. */
export async function uploadBuilderPicture(file:File,progress?:(value:number|null)=>void):Promise<Picture>{
  if(!file.size || file.size>15*1024*1024 || !/\.(png|jpe?g|gif|webp)$/i.test(file.name))throw new Error('Choose a JPG, PNG, GIF or WebP picture up to 15 MB.');
  const body=new FormData();body.append('file',file);
  return http.post<Picture>('/builder/media',body,{quiet:true,timeoutMs:120000,onUploadProgress:progress});
}

/**
 * Lets an editor replace or remove the current picture, including the original activity artwork.
 * @param props - The field label, saved address, optional default picture label and change callbacks.
 * @returns The picture summary, upload controls and media picker.
 */
export function BuilderPictureField({ label, value, change, onRemove, fallbackLabel }: {
  label: string;
  value: string;
  change: (url: string) => void;
  onRemove?: () => void;
  fallbackLabel?: string;
}) {
  const hasPicture = Boolean(value || fallbackLabel);
  const base=useContext(PictureBase);const input=useId();
  const [open,setOpen]=useState(false);const cache=useQueryClient();
  const [busy,setBusy]=useState(false);const flight=useRef(false);
  const [progress,setProgress]=useState<number|null>(0);
  const [error,setError]=useState('');const [size,setSize]=useState<{url:string;width:number;height:number}|null>(null);
  const [chosen,setChosen]=useState<Picture|null>(null);
  const url=/^https:\/\//i.test(value)?value:value && base&& !value.includes('..')?base+value.split('/').map(encodeURIComponent).join('/'):'';
  const choose=(picture:Picture)=>{setChosen(picture);change(picture.url);setOpen(false);setError('');};
  const upload=async(file?:File)=>{if(!file||flight.current)return;flight.current=true;setBusy(true);setProgress(0);setError('');try{choose(await uploadBuilderPicture(file,setProgress));void cache.invalidateQueries({queryKey:['builder-picture-library']});}catch(e){setError(e instanceof Error?e.message:'The picture could not be uploaded.');}finally{flight.current=false;setBusy(false);}};
  const dims=chosen?.url===value?chosen:size?.url===url?size:null;
  return <fieldset className={styles.pictureField}><legend>{label}</legend>
    <div className={styles.pictureSummary}>{url?<img src={url} alt="" onLoad={e=>{const img=e.currentTarget;if(img.naturalWidth)setSize({url,width:img.naturalWidth,height:img.naturalHeight});}}/>:<ImagePlus aria-hidden="true"/>}
    <div><strong>{value ? value.split('/').at(-1) : fallbackLabel || 'Choose a picture'}</strong>{dims&&<small>{dims.width} × {dims.height} px</small>}</div></div>
    <div className={styles.tools}><label className={styles.uploadButton} htmlFor={input}><Upload size={15} aria-hidden="true"/>{busy?'Uploading…':hasPicture?'Replace picture':'Upload picture'}<input id={input} aria-label={hasPicture?'Replace picture':'Upload picture'} type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';void upload(file);}}/></label>
    <Button size="sm" variant="secondary" disabled={busy} icon={<Images size={15}/>} onClick={()=>setOpen(!open)}>Media library</Button>{hasPicture&&<Button size="sm" variant="ghost" disabled={busy} onClick={()=>{if(onRemove)onRemove();else change('');}}>Remove picture</Button>}</div>
    {busy&&<UploadProgress value={progress}/>}
    {error&&<p role="alert">{error}</p>}
    {open&&<MediaGallery choose={choose}/>}
  </fieldset>;
}
