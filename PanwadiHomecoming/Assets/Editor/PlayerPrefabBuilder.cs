using System;
using System.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;
using UnityEngine.Rendering;

namespace Panwadi.EditorTools
{
    /// <summary>Imports the businessman model and clips, and builds the player prefab around them.</summary>
    static class PlayerPrefabBuilder
    {
        public const string PrefabPath = "Assets/Prefabs/Characters/Businessman.prefab";

        const string ModelPath = "Assets/Models/Characters/Businessman/Businessman.fbx";
        const string ControllerPath = "Assets/Animations/Businessman.controller";
        const string MovementPath = "Assets/Settings/PlayerMovementSettings.asset";
        const string RootBone = "Bip01";
        const string GripBone = "Bip01 R Finger2";
        const int IgnoreRaycastLayer = 2;

        // Speed at which each clip's feet stay planted, measured from the forward movement of its root bone:
        // 1.496 m in 1.067 s and 2.357 m in 0.767 s.
        const float WalkClipSpeed = 1.40f;
        const float RunClipSpeed = 3.07f;
        // Slower than this he stands still.
        const float MovingSpeed = 0.15f;

        public static void Build()
        {
            if (EditorAssets.Exists(PrefabPath)) return;

            ImportModel();
            var movement = EditorAssets.LoadOrCreate<PlayerMovementSettings>(MovementPath);
            AnimatorController animations = CreateAnimator(movement);

            var player = new GameObject("Businessman");
            var body = player.AddComponent<CharacterController>();
            body.height = 1.8f;
            body.radius = 0.3f;
            body.center = new Vector3(0f, 0.93f, 0f);
            body.slopeLimit = 50f;
            body.stepOffset = 0.35f;
            body.skinWidth = 0.03f;
            body.minMoveDistance = 0f;

            var controller = player.AddComponent<PlayerController>();
            EditorAssets.SetReferences(controller, ("settings", movement));

            var model = (GameObject)PrefabUtility.InstantiatePrefab(EditorAssets.Load<GameObject>(ModelPath), player.transform);
            model.name = "Model";
            var animator = model.GetComponent<Animator>();
            animator.runtimeAnimatorController = animations;
            animator.applyRootMotion = false;
            foreach (SkinnedMeshRenderer skin in model.GetComponentsInChildren<SkinnedMeshRenderer>()) AddShadow(skin);

            var animation = player.AddComponent<PlayerAnimationController>();
            EditorAssets.SetReferences(animation, ("player", controller), ("settings", movement), ("animator", animator));

            AddTravelBag(player.transform, model.transform);

            // Keeps the camera and ground checks from hitting the player.
            foreach (Transform part in player.GetComponentsInChildren<Transform>(true)) part.gameObject.layer = IgnoreRaycastLayer;

            EditorAssets.SaveAsPrefab(player, PrefabPath);
        }

        static void ImportModel()
        {
            var importer = (ModelImporter)AssetImporter.GetAtPath(ModelPath);
            ConfigureRig(importer);
            importer.importAnimation = false;
            importer.materialImportMode = ModelImporterMaterialImportMode.ImportViaMaterialDescription;
            foreach (string part in new[] { "body", "head" })
            {
                importer.AddRemap(new AssetImporter.SourceAssetIdentifier(typeof(Material), $"m016_{part}"), ArtAssets.Character(part));
            }

            importer.SaveAndReimport();
        }

        static AnimationClip ImportClip(string name)
        {
            string path = ModelPath.Replace(".fbx", $"_{name}.fbx");
            var importer = (ModelImporter)AssetImporter.GetAtPath(path);
            ConfigureRig(importer);
            importer.materialImportMode = ModelImporterMaterialImportMode.None;
            importer.importAnimation = true;

            ModelImporterClipAnimation clip = importer.defaultClipAnimations[0];
            clip.name = name;
            clip.loopTime = true;
            // Body sway and height stay in the pose. Forward travel is left as root motion, which the Animator ignores,
            // so the character steps on the spot and PlayerController does the moving.
            clip.lockRootRotation = true;
            clip.keepOriginalOrientation = true;
            clip.lockRootHeightY = true;
            clip.keepOriginalPositionY = true;
            clip.lockRootPositionXZ = false;
            importer.clipAnimations = new[] { clip };
            importer.SaveAndReimport();

            return AssetDatabase.LoadAllAssetsAtPath(path).OfType<AnimationClip>().First(candidate => candidate.name == name);
        }

        /// <summary>Model and clips share one skeleton, so the clips play directly without humanoid retargeting.</summary>
        static void ConfigureRig(ModelImporter importer)
        {
            importer.animationType = ModelImporterAnimationType.Generic;
            importer.avatarSetup = ModelImporterAvatarSetup.CreateFromThisModel;
            // Keeps bone paths identical in every file.
            importer.preserveHierarchy = true;
            importer.importBlendShapes = false;
            importer.importCameras = false;
            importer.importLights = false;
            // "Root node" on the Rig tab. Without it the body walks away from the player's position. It has no scripting API; the Rig tab writes this same property.
            var rig = new SerializedObject(importer);
            rig.FindProperty("m_HumanDescription.m_RootMotionBoneName").stringValue = RootBone;
            rig.ApplyModifiedPropertiesWithoutUndo();
        }

        static AnimatorController CreateAnimator(PlayerMovementSettings movement)
        {
            var existing = AssetDatabase.LoadAssetAtPath<AnimatorController>(ControllerPath);
            if (existing != null) return existing;

            AnimationClip idle = ImportClip("Idle"), walk = ImportClip("Walk"), run = ImportClip("Run");

            EditorAssets.EnsureFolder("Assets/Animations");
            AnimatorController controller = AnimatorController.CreateAnimatorControllerAtPath(ControllerPath);
            controller.AddParameter(PlayerAnimationController.SpeedParameter, AnimatorControllerParameterType.Float);
            controller.AddParameter(PlayerAnimationController.StepRateParameter, AnimatorControllerParameterType.Float);

            // Standing is not part of the blend tree. A tree plays all its clips in step, so the long idle clip would slow the legs down.
            AnimatorStateMachine states = controller.layers[0].stateMachine;
            AnimatorState standing = states.AddState("Standing");
            standing.motion = idle;
            states.defaultState = standing;

            AnimatorState moving = controller.CreateBlendTreeInController("Moving", out BlendTree tree);
            moving.speedParameter = PlayerAnimationController.StepRateParameter;
            moving.speedParameterActive = true;
            tree.blendType = BlendTreeType.Simple1D;
            tree.blendParameter = PlayerAnimationController.SpeedParameter;
            tree.useAutomaticThresholds = false;
            tree.AddChild(walk, movement.walkSpeed);
            tree.AddChild(run, movement.runSpeed);

            // Play each clip faster or slower so its steps match the ground speed.
            ChildMotion[] motions = tree.children;
            motions[0].timeScale = movement.walkSpeed / WalkClipSpeed;
            motions[1].timeScale = movement.runSpeed / RunClipSpeed;
            tree.children = motions;

            ConnectAtSpeed(standing, moving, AnimatorConditionMode.Greater);
            ConnectAtSpeed(moving, standing, AnimatorConditionMode.Less);
            EditorUtility.SetDirty(controller);
            return controller;
        }

        static void ConnectAtSpeed(AnimatorState from, AnimatorState to, AnimatorConditionMode comparison)
        {
            AnimatorStateTransition change = from.AddTransition(to);
            change.duration = 0.12f;
            change.AddCondition(comparison, MovingSpeed, PlayerAnimationController.SpeedParameter);
        }

        /// <summary>A second figure in the same posture that only casts the shadow. His own materials would push it inwards by up to one dot of the shadow map, and his legs are only two or three dots thick.</summary>
        static void AddShadow(SkinnedMeshRenderer skin)
        {
            var shadow = new GameObject("Shadow").AddComponent<SkinnedMeshRenderer>();
            shadow.transform.SetParent(skin.transform, false);
            shadow.sharedMesh = skin.sharedMesh;
            shadow.bones = skin.bones;
            shadow.rootBone = skin.rootBone;
            shadow.localBounds = skin.localBounds;
            shadow.sharedMaterials = Array.ConvertAll(skin.sharedMaterials, part => ArtAssets.PlayerShadow);
            shadow.shadowCastingMode = ShadowCastingMode.ShadowsOnly;
            skin.shadowCastingMode = ShadowCastingMode.Off;
        }

        static void AddTravelBag(Transform player, Transform model)
        {
            Transform grip = model.GetComponentsInChildren<Transform>(true).FirstOrDefault(bone => bone.name == GripBone);
            if (grip == null) throw new InvalidOperationException($"The model has no \"{GripBone}\" bone to hold the bag.");

            // The origin is the handle; the bag hangs below it, lengthways to the walking direction.
            var shape = new MeshBuffer();
            AddBox(shape, new Vector3(0f, -0.3f, 0f), new Vector3(0.17f, 0.3f, 0.46f));
            AddBox(shape, new Vector3(0f, -0.01f, 0f), new Vector3(0.025f, 0.025f, 0.2f));
            AddBox(shape, new Vector3(0f, -0.08f, 0.09f), new Vector3(0.02f, 0.15f, 0.02f));
            AddBox(shape, new Vector3(0f, -0.08f, -0.09f), new Vector3(0.02f, 0.15f, 0.02f));

            const string meshPath = "Assets/Models/Characters/Businessman/TravelBag.asset";
            var mesh = AssetDatabase.LoadAssetAtPath<Mesh>(meshPath);
            if (mesh == null)
            {
                mesh = new Mesh { name = "TravelBag" };
                mesh.SetVertices(shape.Vertices);
                mesh.SetNormals(shape.Normals);
                mesh.SetUVs(0, shape.Uvs);
                mesh.SetTriangles(shape.Triangles, 0);
                mesh.RecalculateBounds();
                AssetDatabase.CreateAsset(mesh, meshPath);
            }

            var bag = new GameObject("TravelBag");
            bag.transform.SetParent(player, false);
            bag.AddComponent<MeshFilter>().sharedMesh = mesh;
            bag.AddComponent<MeshRenderer>().sharedMaterial = ArtAssets.Leather;
            EditorAssets.SetReferences(bag.AddComponent<CarriedBag>(), ("grip", grip), ("carrier", player));
        }

        static void AddBox(MeshBuffer mesh, Vector3 centre, Vector3 size) =>
            mesh.AddBox(centre, Vector3.right * (size.x * 0.5f), Vector3.up * (size.y * 0.5f), Vector3.forward * (size.z * 0.5f));
    }
}
