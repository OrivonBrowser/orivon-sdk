// Vulkan from Rust by ash, linked: an instance, its cards, a device, and a buffer filled by the card and read back.
use ash::vk;
fn main() { unsafe {
    let entry = ash::Entry::linked();
    let app = vk::ApplicationInfo::default().api_version(vk::API_VERSION_1_1);
    let instance = entry.create_instance(&vk::InstanceCreateInfo::default().application_info(&app), None).unwrap();
    let card = instance.enumerate_physical_devices().unwrap()[0];
    println!("card: {:?}", instance.get_physical_device_properties(card).device_name_as_c_str().unwrap());
    let one = [1.0]; let q = [vk::DeviceQueueCreateInfo::default().queue_priorities(&one)];
    let d = instance.create_device(card, &vk::DeviceCreateInfo::default().queue_create_infos(&q), None).unwrap();
    let b = d.create_buffer(&vk::BufferCreateInfo::default().size(1024).usage(vk::BufferUsageFlags::TRANSFER_DST), None).unwrap();
    let need = d.get_buffer_memory_requirements(b); let kinds = instance.get_physical_device_memory_properties(card);
    let kind = (0..kinds.memory_type_count).find(|&i| need.memory_type_bits >> i & 1 == 1 && kinds.memory_types[i as usize].property_flags.contains(vk::MemoryPropertyFlags::HOST_VISIBLE | vk::MemoryPropertyFlags::HOST_COHERENT)).unwrap();
    let m = d.allocate_memory(&vk::MemoryAllocateInfo::default().allocation_size(need.size).memory_type_index(kind), None).unwrap(); d.bind_buffer_memory(b, m, 0).unwrap();
    let pool = d.create_command_pool(&vk::CommandPoolCreateInfo::default(), None).unwrap();
    let c = d.allocate_command_buffers(&vk::CommandBufferAllocateInfo::default().command_pool(pool).command_buffer_count(1)).unwrap()[0];
    d.begin_command_buffer(c, &Default::default()).unwrap(); d.cmd_fill_buffer(c, b, 0, 1024, 0xcafe0042); d.end_command_buffer(c).unwrap();
    let queue = d.get_device_queue(0, 0); let list = [c]; d.queue_submit(queue, &[vk::SubmitInfo::default().command_buffers(&list)], vk::Fence::null()).unwrap(); d.queue_wait_idle(queue).unwrap();
    let p = d.map_memory(m, 0, 1024, Default::default()).unwrap() as *const u32;
    println!("{} ash.fill", if (0..256).all(|i| *p.add(i) == 0xcafe0042) { "ok" } else { "not ok" });
} }
