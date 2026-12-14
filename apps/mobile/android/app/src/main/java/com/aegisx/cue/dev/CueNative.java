package com.aegisx.cue.dev;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name="CueNative")
public class CueNative extends Plugin {
    private static final String ALIAS="cue-secrets-v1";
    private String pendingReport;
    private String lastSavedReport;
    private File directory() throws Exception {
        File dir=new File(getContext().getNoBackupFilesDir(),"cue-secrets");
        if(!dir.isDirectory()&&!dir.mkdirs())throw new Exception("Storage unavailable");
        return dir;
    }
    private String reference(PluginCall call) throws Exception {
        String id=call.getString("reference");
        if(id==null||!id.matches("[a-f0-9-]{36}"))throw new Exception("Invalid reference");
        return id;
    }
    private SecretKey key(boolean create) throws Exception {
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
        if(store.containsAlias(ALIAS))return (SecretKey)store.getKey(ALIAS,null);
        if(!create)throw new Exception("Key unavailable");
        KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }
    @PluginMethod public synchronized void putSecret(PluginCall call) {
        AtomicFile file=null;FileOutputStream output=null;
        try {
            String id=reference(call),value=call.getString("value");
            if(value==null||value.length()>262144)throw new Exception("Invalid secret");
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key(true));
            cipher.updateAAD(id.getBytes(StandardCharsets.UTF_8));
            byte[] encrypted=cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)),iv=cipher.getIV();
            byte[] bytes=ByteBuffer.allocate(1+iv.length+encrypted.length).put((byte)iv.length).put(iv).put(encrypted).array();
            file=new AtomicFile(new File(directory(),id));output=file.startWrite();output.write(bytes);file.finishWrite(output);
            call.resolve();
        }catch(Exception error){if(file!=null&&output!=null)file.failWrite(output);call.reject("Secure credential write failed. Saved data was not reset.");}
    }
    @PluginMethod public synchronized void getSecret(PluginCall call) {
        try {
            String id=reference(call);byte[] bytes=new AtomicFile(new File(directory(),id)).readFully();
            if(bytes.length<30||bytes.length>300000||(bytes[0]&255)!=12)throw new Exception("Invalid ciphertext");
            ByteBuffer buffer=ByteBuffer.wrap(bytes);int length=buffer.get()&255;byte[] iv=new byte[length];buffer.get(iv);
            byte[] encrypted=new byte[buffer.remaining()];buffer.get(encrypted);
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.DECRYPT_MODE,key(false),new GCMParameterSpec(128,iv));cipher.updateAAD(id.getBytes(StandardCharsets.UTF_8));
            JSObject result=new JSObject();result.put("value",new String(cipher.doFinal(encrypted),StandardCharsets.UTF_8));call.resolve(result);
        }catch(Exception error){call.reject("Saved credentials could not be unlocked. Do not reset club data.");}
    }
    @PluginMethod public synchronized void retainSecret(PluginCall call) {
        try {
            String keep=reference(call);File[] files=directory().listFiles();
            if(files!=null)for(File file:files)if(file.getName().matches("[a-f0-9-]{36}")&&!file.getName().equals(keep))new AtomicFile(file).delete();
            call.resolve();
        }catch(Exception error){call.reject("Credential cleanup unavailable.");}
    }
    /** Several clubs on one phone each keep one current secret. Keeps every listed reference and removes the rest. */
    @PluginMethod public synchronized void retainSecrets(PluginCall call) {
        try {
            com.getcapacitor.JSArray list=call.getArray("references");
            if(list==null||list.length()<1||list.length()>64)throw new Exception("Invalid references");
            java.util.HashSet<String> keep=new java.util.HashSet<>();
            for(int i=0;i<list.length();i++){String id=list.getString(i);if(id==null||!id.matches("[a-f0-9-]{36}"))throw new Exception("Invalid reference");keep.add(id);}
            File[] files=directory().listFiles();
            if(files!=null)for(File file:files)if(file.getName().matches("[a-f0-9-]{36}")&&!keep.contains(file.getName()))new AtomicFile(file).delete();
            call.resolve();
        }catch(Exception error){call.reject("Credential cleanup unavailable.");}
    }
    @PluginMethod public void saveCsv(PluginCall call) {
        String content=call.getString("content"),name=call.getString("name");
        if(pendingReport!=null){call.reject("Finish the current export first.");return;}
        if(content==null||content.length()>8*1024*1024||name==null||!name.matches("[a-zA-Z0-9._-]+\\.csv")){call.reject("Invalid report.");return;}
        pendingReport=content;
        Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("text/csv").putExtra(Intent.EXTRA_TITLE,name);
        try{startActivityForResult(call,intent,"reportCreated");}catch(Exception error){pendingReport=null;call.reject("No document picker is available.");}
    }
    @ActivityCallback private void reportCreated(PluginCall call,ActivityResult result) {
        String content=pendingReport;pendingReport=null;if(call==null)return;
        if(result.getResultCode()!=Activity.RESULT_OK){JSObject value=new JSObject();value.put("saved",false);call.resolve(value);return;}
        try {
            if(content==null||result.getData()==null||result.getData().getData()==null)throw new Exception("Export interrupted");
            try(OutputStream stream=getContext().getContentResolver().openOutputStream(result.getData().getData(),"wt")){
                if(stream==null)throw new Exception("Cannot write report");stream.write(content.getBytes(StandardCharsets.UTF_8));stream.flush();
            }
            lastSavedReport=result.getData().getData().toString();
            JSObject value=new JSObject();value.put("saved",true);value.put("uri",lastSavedReport);call.resolve(value);
        }catch(Exception error){call.reject("Report was not saved. Retry export; club records are unchanged.");}
    }
    /** Shares the report file that saveCsv just wrote. Only that file can be shared, never an arbitrary URI. */
    @PluginMethod public void shareCsv(PluginCall call) {
        String uri=call.getString("uri");
        if(uri==null||!uri.equals(lastSavedReport)){call.reject("Save the report first.");return;}
        try {
            Uri target=Uri.parse(uri);
            Intent send=new Intent(Intent.ACTION_SEND).setType("text/csv").putExtra(Intent.EXTRA_STREAM,target).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            send.setClipData(ClipData.newRawUri("",target));
            getActivity().startActivity(Intent.createChooser(send,"Share report").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
            call.resolve();
        }catch(Exception error){call.reject("Sharing is not available.");}
    }
}
