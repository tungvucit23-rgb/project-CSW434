package vn.dichung.presentation.helper;
import android.app.Instrumentation;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Base64;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;
import java.nio.charset.StandardCharsets;

/** ADB instrumentation sets only the currently focused editable UI node. No network, files or business API. */
public final class UnicodeInput extends Instrumentation {
  private Bundle arguments;
  @Override public void onCreate(Bundle args) { arguments=args; start(); }
  @Override public void onStart() {
    Bundle result=new Bundle();
    try {
      String text=new String(Base64.decode(arguments.getString("text64",""),Base64.DEFAULT),StandardCharsets.UTF_8);
      AccessibilityServiceInfo service=getUiAutomation().getServiceInfo();
      service.flags|=AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS;
      getUiAutomation().setServiceInfo(service);
      AccessibilityNodeInfo focused=null;
      for(int attempt=0;attempt<15;attempt++) {
        AccessibilityNodeInfo root=getUiAutomation().getRootInActiveWindow();
        focused=root==null?null:root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
        if(focused==null||!focused.isEditable()) {
          for(AccessibilityWindowInfo window:getUiAutomation().getWindows()) {
            AccessibilityNodeInfo windowRoot=window.getRoot();
            AccessibilityNodeInfo candidate=windowRoot==null?null:windowRoot.findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
            if(candidate!=null&&candidate.isEditable()){focused=candidate;break;}
          }
        }
        if(focused!=null&&focused.isEditable())break;
        SystemClock.sleep(100);
      }
      if(focused==null||!focused.isEditable())throw new IllegalStateException("NO_FOCUSED_EDITABLE_NODE");
      Bundle data=new Bundle();data.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,text);
      if(!focused.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT,data))throw new IllegalStateException("SET_TEXT_REJECTED");
      result.putString("status","TEXT_SET");finish(-1,result);
    } catch(Exception error) { result.putString("status","INPUT_FAILED");result.putString("reason",error instanceof IllegalStateException?error.getMessage():error.getClass().getSimpleName());finish(0,result); }
  }
}
