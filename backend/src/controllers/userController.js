/**
 * Controlador de gestión de usuarios (funciones de administrador).
 * @param {import('../services/userService.js').UserService} userService
 */
export function createUserController(userService) {
  return {
    /**
     * GET /api/users
     * Lista todos los usuarios registrados.
     */
    list: async (_req, res, next) => {
      try {
        const users = await userService.listUsers();
        res.status(200).json({
          ok: true,
          data: { users }
        });
      } catch (err) {
        next(err);
      }
    },

    /**
     * GET /api/users/:id
     * Obtiene un usuario por su ID.
     */
    getById: async (req, res, next) => {
      try {
        const user = await userService.getUserById(req.params.id);
        res.status(200).json({
          ok: true,
          data: { user }
        });
      } catch (err) {
        next(err);
      }
    },

    /**
     * POST /api/users
     * Crea un nuevo usuario (Nombre, Apellido, Login, Clave, rol opcional).
     */
    create: async (req, res, next) => {
      try {
        const user = await userService.createUser(req.body || {});
        res.status(201).json({
          ok: true,
          data: { user }
        });
      } catch (err) {
        next(err);
      }
    },

    /**
     * DELETE /api/users/:id
     * Elimina un usuario por su ID.
     */
    remove: async (req, res, next) => {
      try {
        const deleted = await userService.deleteUser(req.params.id, req.user.id);
        res.status(200).json({
          ok: true,
          data: { deleted }
        });
      } catch (err) {
        next(err);
      }
    }
  };
}
