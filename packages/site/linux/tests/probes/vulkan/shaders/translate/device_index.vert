#version 450
// gl_DeviceIndex: one device a group, so 0.
#extension GL_EXT_device_group : require
void main(){ gl_Position=vec4(float(gl_DeviceIndex),0,0,1); }
