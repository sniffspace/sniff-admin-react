import styles from './DesignTools.module.css';

/** Shows actual file transfer progress and the subsequent server processing stage. */
export function UploadProgress({value}:{value:number|null}){
  const message=value===100?'Processing picture…':value===null?'Uploading picture…':'Uploading picture · '+value+'%';
  return <div className={styles.progress} role="status"><span>{message}</span><progress aria-label="Picture upload progress" max={100} value={value===null||value===100?undefined:value}/></div>;
}
